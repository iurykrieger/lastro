namespace Lastro.Tests;

/// <summary>The code of sdks/typescript/subjects/tests.mjs as a .NET subject: what it prints depends on the input.</summary>
public static class PrintExample
{
    public static Env Print(Env input)
    {
        var x = (int)input["x"].AsNumber;
        var text = new string((char)('a' + x), new[] { 5, 20_000, 20_001 }[x % 3]);
        (x < 3 ? Console.Out : Console.Error).Write(text);
        return Env.From(new Dictionary<string, object?> { ["y"] = true });
    }
}
