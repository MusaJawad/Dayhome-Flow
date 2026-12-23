using System.Globalization;
using System.Text;
using DayhomeFlowApi.Models;

namespace DayhomeFlowApi.Scanning;

/// <summary>Finds which child on the educator's list a handwritten name refers to.</summary>
public static class NameMatcher
{
    public record Match(Child? Child, bool IsCertain);

    public static Match Find(string written, IReadOnlyList<Child> children)
    {
        var name = Normalize(written);
        if (name.Length == 0) return new Match(null, false);

        var exact = children.Where(c => Forms(c).Contains(name)).ToList();
        if (exact.Count == 1) return new Match(exact[0], true);
        if (exact.Count > 1) return new Match(null, false); // Two children fit, so ask.

        var ranked = children
            .Select(c => (Child: c, Distance: Forms(c).Min(form => Distance(name, form))))
            .OrderBy(c => c.Distance)
            .ToList();

        if (ranked.Count == 0) return new Match(null, false);

        // Allow a small slip, clearly closer than the next child. It is always shown to the educator.
        var allowed = name.Length <= 4 ? 1 : 2;
        var isClear = ranked.Count == 1 || ranked[1].Distance > ranked[0].Distance;

        return ranked[0].Distance <= allowed && isClear
            ? new Match(ranked[0].Child, false)
            : new Match(null, false);
    }

    private static HashSet<string> Forms(Child child)
    {
        var first = Normalize(child.FirstName);
        var last = Normalize(child.LastName);
        var forms = new HashSet<string> { first, $"{first} {last}".Trim(), $"{last} {first}".Trim() };
        if (last.Length > 0) forms.Add($"{first} {last[0]}");
        return forms;
    }

    /// <summary>Lower case, no accents or punctuation, single spaces.</summary>
    private static string Normalize(string text)
    {
        var builder = new StringBuilder();
        foreach (var c in text.Normalize(NormalizationForm.FormD))
        {
            if (CharUnicodeInfo.GetUnicodeCategory(c) == UnicodeCategory.NonSpacingMark) continue;
            if (c is '\'' or '’') continue;
            builder.Append(char.IsLetter(c) ? char.ToLowerInvariant(c) : ' ');
        }
        return string.Join(' ', builder.ToString().Split(' ', StringSplitOptions.RemoveEmptyEntries));
    }

    private static int Distance(string a, string b)
    {
        var row = Enumerable.Range(0, b.Length + 1).ToArray();
        for (var i = 1; i <= a.Length; i++)
        {
            var diagonal = row[0];
            row[0] = i;
            for (var j = 1; j <= b.Length; j++)
            {
                var above = row[j];
                row[j] = Math.Min(Math.Min(above, row[j - 1]) + 1, diagonal + (a[i - 1] == b[j - 1] ? 0 : 1));
                diagonal = above;
            }
        }
        return row[b.Length];
    }
}
