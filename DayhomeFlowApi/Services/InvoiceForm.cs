using ClosedXML.Excel;

namespace DayhomeFlowApi.Services;

/// <summary>
/// The agency's blank Excel invoice. It belongs to the agency, so it isn't in the repository:
/// the server reads it from a private file. How to set it up: docs/invoice-form.md
/// </summary>
public class InvoiceForm
{
    public const string SheetName = "Educator Invoice - v3";
    private const string DefaultSecretPath = "/etc/secrets/invoice-form.txt";
    private const string Help = "See docs/invoice-form.md.";

    private readonly byte[] _file;

    private InvoiceForm(byte[] file) => _file = file;

    /// <summary>
    /// Runs once at startup, so a server without a working form never replaces one that has it.
    /// </summary>
    public static InvoiceForm Load(IConfiguration configuration, IHostEnvironment environment)
    {
        var secretPath = configuration["InvoiceFormPath"];
        if (string.IsNullOrWhiteSpace(secretPath)) secretPath = DefaultSecretPath;

        var localPath = Path.Combine(environment.ContentRootPath, "Templates", "EducatorInvoiceTemplate.xlsx");

        if (File.Exists(secretPath)) return Check(DecodeText(secretPath), secretPath);
        if (File.Exists(localPath)) return Check(File.ReadAllBytes(localPath), localPath);
        if (environment.IsDevelopment()) return new InvoiceForm(PracticeForm());

        throw new InvalidOperationException($"The invoice form is missing. Expected it at {secretPath}. {Help}");
    }

    public XLWorkbook Open() => new(new MemoryStream(_file));

    // Render's secret files hold text only, so the spreadsheet is stored as base64.
    private static byte[] DecodeText(string path)
    {
        try
        {
            return Convert.FromBase64String(File.ReadAllText(path).Trim());
        }
        catch (FormatException error)
        {
            throw new InvalidOperationException($"The invoice form at {path} wasn't pasted completely. {Help}", error);
        }
    }

    private static InvoiceForm Check(byte[] file, string path)
    {
        var form = new InvoiceForm(file);
        try
        {
            using var workbook = form.Open();
            workbook.Worksheet(SheetName);
            return form;
        }
        catch (Exception error)
        {
            throw new InvalidOperationException(
                $"The invoice form at {path} can't be opened, or has no \"{SheetName}\" sheet. {Help}", error);
        }
    }

    /// <summary>A plain stand-in with the same cells, for working on the app without the real form.</summary>
    private static byte[] PracticeForm()
    {
        using var workbook = new XLWorkbook();
        var sheet = workbook.AddWorksheet(SheetName);

        sheet.Cell("A1").Value = "PRACTICE FORM, NOT THE AGENCY'S";
        sheet.Cell("M1").Value = "Name";
        sheet.Cell("M2").Value = "Month";
        sheet.Cell("T2").Value = "Year";
        sheet.Cell("M3").Value = "Phone";
        sheet.Cell("A6").Value = "Child";
        for (var day = 1; day <= 31; day++) sheet.Cell(6, day + 2).Value = day;
        sheet.Cell("AH6").Value = "Hours";
        sheet.Cell("A33").Value = "Parents";
        sheet.Column(1).Width = 32;
        sheet.Columns(3, 33).Width = 5;

        using var stream = new MemoryStream();
        workbook.SaveAs(stream);
        return stream.ToArray();
    }
}
