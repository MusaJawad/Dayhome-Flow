#:package OllamaSharp@5.5.7
#:property PublishAot=false

// Step 1: send one sentence to a model on your own PC and get attendance changes back.
// Run it from this folder with:  dotnet run first.cs
// Made-up names only.

using Microsoft.Extensions.AI;
using OllamaSharp;
using OllamaSharp.Models;
using System.Text.RegularExpressions;

IChatClient model = new OllamaApiClient(new Uri("http://localhost:11434"), "qwen3.5:9b");

// Temperature 0 makes answers steadier. Think = false skips the long reasoning, so it's faster.
var options = new ChatOptions { Temperature = 0 }.AddOllamaOption(OllamaOption.Think, false);

var today = new DateOnly(2026, 12, 31); // Fixed, so "yesterday" means the same thing on every run.

var tests = new List<TestCase>
{
    new("Maya in at 8, out at 5",
    [
        new("Maya", today, ChildStatus.arrived, "08:00", null),
        new("Maya", today, ChildStatus.left, "17:00", null),
    ]),

    new("Sam left at 5:30, no wait, 5:15",
    [
        new("Sam", today, ChildStatus.left, "17:15", null),
    ]),
    new("Lily is away today",
    [
        new("Lily", today, ChildStatus.away, null, null),
    ]),

    new("Everyone here except Leo",
    [
        new("Leo", today, ChildStatus.away, null, null),
        new("Maya", today, ChildStatus.arrived, null, null),
        new("Sam", today, ChildStatus.arrived, null, null),
        new("Lily", today, ChildStatus.arrived, null, null),
        new("Andrew", today, ChildStatus.arrived, null, null),
        new("Libra", today, ChildStatus.arrived, null, null),
        new("Scorpio", today, ChildStatus.arrived, null, null),
    ]),

    new("Maya got here at 7:40, Leo's away today, and Sam left at 4 yesterday",
    [
        new("Maya", today, ChildStatus.arrived, "07:40", null),
        new("Leo", today, ChildStatus.away, null, null),
        new("Sam", today.AddDays(-1), ChildStatus.left, "16:00", null),
    ]),
    new("Andrew go here on tuesday at 10:00, Lily left at 3:30",
    [
        new("Andrew", today.AddDays(-2), ChildStatus.arrived, "10:00", null),
        new("Lily", today, ChildStatus.left, "15:30", null),
    ]),
    new("Sam lft 430",
    [
        new("Sam", today, ChildStatus.left, "16:30", null),
    ]),
    new("Libra and Lily lweft at 4:15",
    [
        new("Libra", today, ChildStatus.left, "16:15", null),
        new("Lily", today, ChildStatus.left, "16:15", null),
    ]),
    new("Scorpio left at 11",
    [
        new("Scorpio", today, ChildStatus.left, "11:00", null),
    ]),
    new("out of diamonds, but Leo is here",
    [
        new("Leo", today, ChildStatus.arrived, null, null),
    ]),
        new("we're out of diapers",
    [
    ]),
        new("Lily in 815",
    [
        new("Lily", today, ChildStatus.arrived, "08:15", null),
    ]),
    new("Maya in 840, Sam out 450, Leo away",
    [
        new("Maya", today, ChildStatus.arrived, "08:40", null),
        new("Sam", today, ChildStatus.left, "16:50", null),
        new("Leo", today, ChildStatus.away, null, null),
    ]),
    new("maya here at 9, then sh lft af 5",
    [
        new("Maya", today, ChildStatus.arrived, "09:00", null),
        new("Maya", today, ChildStatus.left, "17:00", null),
    ]),
    new("Lily in 8:15, Leo out 3:55, Sam away",
    [
        new("Lily", today, ChildStatus.arrived, "08:15", null),
        new("Leo", today, ChildStatus.left, "15:55", null),
        new("Sam", today, ChildStatus.away, null, null),
    ]),
    new("maya not coming today, sam in 8:40, leo out 6:20",
    [
        new("Maya", today, ChildStatus.away, null, null),
        new("Sam", today, ChildStatus.arrived, "08:40", null),
        new("Leo", today, ChildStatus.left, "18:20", null),
    ]),
    new("all kids are in today but not sam and lily",
    [
        new("Sam", today, ChildStatus.away, null, null),
        new("Lily", today, ChildStatus.away, null, null),
        new("Maya", today, ChildStatus.arrived, null, null),
        new("Leo", today, ChildStatus.arrived, null, null),
        new("Andrew", today, ChildStatus.arrived, null, null),
        new("Libra", today, ChildStatus.arrived, null, null),
        new("Scorpio", today, ChildStatus.arrived, null, null),

    ]),
    new("Everyone is here today",
    [
        new("Maya", today, ChildStatus.arrived, null, null),
        new("Sam", today, ChildStatus.arrived, null, null),
        new("Lily", today, ChildStatus.arrived, null, null),
        new("Leo", today, ChildStatus.arrived, null, null),
        new("Andrew", today, ChildStatus.arrived, null, null),
        new("Libra", today, ChildStatus.arrived, null, null),
        new("Scorpio", today, ChildStatus.arrived, null, null),
    ]),
    new("Andrew is here, we need more wipes",
    [
        new("Andrew", today, ChildStatus.arrived, null, null),
    ]),
    new("The whole gang is here today",
    [
        new("Maya", today, ChildStatus.arrived, null, null),
        new("Sam", today, ChildStatus.arrived, null, null),
        new("Lily", today, ChildStatus.arrived, null, null),
        new("Leo", today, ChildStatus.arrived, null, null),
        new("Andrew", today, ChildStatus.arrived, null, null),
        new("Libra", today, ChildStatus.arrived, null, null),
        new("Scorpio", today, ChildStatus.arrived, null, null),
    ]),


};

var newTests = new List<TestCase>
{
    new("morning! sam just got here, its 8:25",
    [
        new("Sam", today, ChildStatus.arrived, "08:25", null),
    ]),
    new("Lilly picked up at noon",
    [
        new("Lily", today, ChildStatus.left, "12:00", null),
    ]),
    new("leo left half past 4",
    [
        new("Leo", today, ChildStatus.left, "16:30", null),
    ]),
    new("Andrew was here monday 9 to 430",
    [
        new("Andrew", today.AddDays(-3), ChildStatus.arrived, "09:00", null),
        new("Andrew", today.AddDays(-3), ChildStatus.left, "16:30", null),
    ]),
    new("mayas mom is running late, she'll be here around 6",
    [
    ]),
    new("can you send me the december invoice?",
    [
    ]),
    new("scorpio and libra both in at 745, scorpio gone by 1",
    [
        new("Scorpio", today, ChildStatus.arrived, "07:45", null),
        new("Libra", today, ChildStatus.arrived, "07:45", null),
        new("Scorpio", today, ChildStatus.left, "13:00", null),
    ]),
    new("sam didnt come yesterday, back today at 8:10",
    [
        new("Sam", today.AddDays(-1), ChildStatus.away, null, null),
        new("Sam", today, ChildStatus.arrived, "08:10", null),
    ]),
    new("everyone left by 5:45 except maya, she left at 6:05",
    [
        new("Sam", today, ChildStatus.left, "17:45", null),
        new("Lily", today, ChildStatus.left, "17:45", null),
        new("Leo", today, ChildStatus.left, "17:45", null),
        new("Andrew", today, ChildStatus.left, "17:45", null),
        new("Libra", today, ChildStatus.left, "17:45", null),
        new("Scorpio", today, ChildStatus.left, "17:45", null),
        new("Maya", today, ChildStatus.left, "18:05", null),
    ]),
    new("oops andrew came at 9:10 not 8:50",
    [
        new("Andrew", today, ChildStatus.arrived, "09:10", null),
    ]),
    new("everyone in at 815, leo left at 2",
    [
        new("Maya", today, ChildStatus.arrived, "08:15", null),
        new("Sam", today, ChildStatus.arrived, "08:15", null),
        new("Lily", today, ChildStatus.arrived, "08:15", null),
        new("Leo", today, ChildStatus.arrived, "08:15", null),
        new("Andrew", today, ChildStatus.arrived, "08:15", null),
        new("Libra", today, ChildStatus.arrived, "08:15", null),
        new("Scorpio", today, ChildStatus.arrived, "08:15", null),
        new("Leo", today, ChildStatus.left, "14:00", null),
    ]),

};



var children = new[] { "Maya", "Sam", "Lily", "Leo", "Andrew", "Libra", "Scorpio" };
var opens = new TimeOnly(6, 30);
var closes = new TimeOnly(18, 30);


var instructions = $"""
    You turn a childcare provider's message into attendance changes.
    Make a separate change each time a child arrived, left or was away. One child can have several, even on different days.
    "arrived" means the child came or is here. "left" means the child was here and went home. "away" means the child never came that day.
    Only record changes that have already happened, not future changes or guesses later.
    The children are: {string.Join(", ", children)}. Only use these names, or "Everyone".
    Only use "Everyone" when the message says "everyone", "all kids", "all children" or something similar. Otherwise, only use the children it mentions.
    With "Everyone", don't list the children. Make one change for "Everyone", then one for each child the message says is different.
    If everyone is here except a child, "Everyone" arrived and that child is away.
    For Day, use the day the message mentions for that child. If it doesn't mention one, use Today.
    Leaving "at 3" means the child left at 3pm, and formatting should be 24 hour clock (15:00).
    Times can be typed in many ways: 3:20, 3:20pm, 15:20, 1520 and 320 all mean the same time.
    For example, "Zoe in 750" means she arrived at 07:50, and "Zoe out 320" means she left at 15:20.
    If something is unclear, leave it empty and put a short question in Question.
    """;

Console.WriteLine(AskAbout(new Spoken("Sam", Day.Today, ChildStatus.left, "15:30", null), "Sam lft 430"));
Console.WriteLine(AskAbout(new Spoken("Leo", Day.Today, ChildStatus.away, "16:30", null), "leo left at 430"));


var fake = new List<Spoken>
{
    new("Everyone", Day.Today, ChildStatus.left, "17:45", null),
    new("Maya", Day.Today, ChildStatus.left, "18:05", null),
};
foreach (var s in FillInEveryone(fake, children)) Console.WriteLine($"{s.Child} {s.Status} {s.Time}");

var passed = 0;

foreach (var test in tests.Concat(newTests))
{
    Console.WriteLine($"--- {test.Message}");



    var answer = await model.GetResponseAsync<Reading>(
        [
            new ChatMessage(ChatRole.System, instructions),
            new ChatMessage(ChatRole.User, test.Message)
        ],
        options);

    var allowed = answer.Result.Changes
        .Where(s => s.Child != "Everyone" || TalksAboutGroup(test.Message))
        .ToList();

    var changes = FillInEveryone(allowed, children)
        .Select(s => FixHours(s, opens, closes))
        .Select(s => new Change(s.Child, ToDate(s.Day, today), s.Status, s.Time, AskAbout(s, test.Message)))
        .ToList();

    foreach (var change in changes)
    {
        if (change.Date > today)
        {
            Console.WriteLine($"Warning: {change.Child} has a change in the future ({change.Date:yyyy-MM-dd})");
        }
        if (change.Date < today.AddDays(-31))
        {
            Console.WriteLine($"Warning: {change.Child} has a change in the past ({change.Date:yyyy-MM-dd})");
        }

        var time = string.IsNullOrWhiteSpace(change.Time) ? "no time" : change.Time;
        var question = string.IsNullOrWhiteSpace(change.Question) ? "none" : change.Question;

        Console.WriteLine($"{change.Child}  {change.Status} on {change.Date:yyyy-MM-dd} at {time} Question: {question}");
    }

    foreach (var child in Forgotten(test.Message, changes, children))
    {
        Console.WriteLine($"You mentioned {child}, but I didn't record anything. What happened?");
    }

    var got = changes.Select(Describe).Order();
    var expected = test.Expected.Select(Describe).Order();

    if (got.SequenceEqual(expected))
    {
        passed++;
        System.Console.WriteLine("PASS");
    }
    else
    {
        System.Console.WriteLine("FAIL");
    }
}

Console.WriteLine($"Passed {passed} of {tests.Concat(newTests).Count()} tests");

static string Describe(Change c) =>
    $"{c.Child} {c.Status} {c.Date:yyyy-MM-dd} {c.Time}";


static DateOnly ToDate(Day day, DateOnly today)
{
    if (day == Day.Today) return today;
    if (day == Day.Yesterday) return today.AddDays(-1);

    var date = today;
    while (date.DayOfWeek.ToString() != day.ToString())
    {
        // go back one day
        date = date.AddDays(-1);
    }
    return date;
}

static string? AskAbout(Spoken s, string message)
{
    var noTime = string.IsNullOrWhiteSpace(s.Time);

    if (s.Status == ChildStatus.arrived && noTime)
    {
        return $"What time did {s.Child} arrive?";
    }
    if (s.Status == ChildStatus.left && noTime)
    {
        return $"What time did {s.Child} leave?";

    }
    if (s.Status == ChildStatus.away && !noTime)
    {
        return $"Was {s.Child} away all day, or did they leave?";
    }


    if (!noTime && !TimeIsInMessage(s.Time!, message))
    {
        return $"I'm not sure about the time for {s.Child}. What time was it?";
    }

    return s.Question;
}

static Spoken FixHours(Spoken s, TimeOnly opens, TimeOnly closes)
{
    if (!TimeOnly.TryParse(s.Time, out var time)) return s;

    var later = time.AddHours(12);

    if (time.Hour < 12 && !time.IsBetween(opens, closes) && later.IsBetween(opens, closes))
    {
        return s with { Time = later.ToString("HH:mm") };
    }

    return s;
}

static bool TalksAboutGroup(string message)
{
    return Regex.IsMatch(message, @"\b(everyone|everybody|all|gang|group|kids|children)\b", RegexOptions.IgnoreCase);
}

static List<string> Forgotten(string message, List<Change> changes, string[] children)
{
    var result = new List<string>();

    foreach (var child in children)
    {
        // Finds Leo, leo, Leo's and leos, but not "leopard"
        var named = Regex.IsMatch(message, $@"\b{child}('?s)?\b", RegexOptions.IgnoreCase);

        var hasChange = changes.Any(c => c.Child == child);

        if (named && !hasChange)
        {
            result.Add(child);
        }
    }
    return result;
}



static List<Spoken> FillInEveryone(List<Spoken> changes, string[] children)
{
    var result = new List<Spoken>();

    foreach (var s in changes)
    {
        if (s.Child != "Everyone")
        {
            result.Add(s);
            continue;
        }

        foreach (var child in children)
        {

            var skip = changes.Any(c => c.Child == child && c.Day == s.Day && c.Status == s.Status);

            skip |= changes.Any(c => c.Child == child && c.Day == s.Day && c.Status == ChildStatus.away);

            if (!skip)
            {
                result.Add(s with { Child = child });
            }
        }
    }
    return result;
}

static bool TimeIsInMessage(string time, string message)
{
    if (!TimeOnly.TryParse(time, out var wanted)) return false;

    // Finds every number in the message, like 8, 430 or 5:15
    foreach (Match match in Regex.Matches(message, @"\d{1,2}:\d{2}|\d{1,4}"))
    {
        var number = int.Parse(match.Value.Replace(":", "")); // 5:15 becomes 515
        var hour = number;
        var minute = 0;

        if (number >= 100)
        {
            hour = number / 100;
            minute = number % 100;
        }

        if (hour % 12 == wanted.Hour % 12 && minute == wanted.Minute)
        {
            return true;
        }

    }
    return false;
}

enum ChildStatus { arrived, left, away }
enum Day { Today, Yesterday, Monday, Tuesday, Wednesday, Thursday, Friday, Saturday, Sunday }

record Reading(List<Spoken> Changes);
record Change(string Child, DateOnly Date, ChildStatus Status, string? Time, string? Question);

record TestCase(string Message, List<Change> Expected);

record Spoken(string Child, Day Day, ChildStatus Status, string? Time, string? Question);
