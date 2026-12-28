# Setting up the invoice form

The blank Excel invoice belongs to the agency, so it's kept out of this repository. The live server won't start
without it, and an update that's missing it fails while the version before keeps running.

## On Render

Render's secret files hold text, so the spreadsheet is stored as base64 text.

1. Make the text file. On Windows, in PowerShell:

   ```
   [Convert]::ToBase64String([IO.File]::ReadAllBytes("C:\path\to\form.xlsx")) | Set-Clipboard
   ```

2. Open the API service on Render, then **Environment**. Under **Secret Files**, add a file named `invoice-form.txt`
   and paste the text as its contents.
3. Save and deploy.

## On your computer

Put the form at `DayhomeFlowApi/Templates/EducatorInvoiceTemplate.xlsx`. Git ignores it. Without it, invoices are
filled into a plain practice form.
