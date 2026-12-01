namespace Restaurant.Application.Features.Games;

// "Boşqab Qülləsi": boşqab sağa-sola gedir, düz vaxtında buraxıb qülləni hündürə tikirsən. Kənara çıxan hissə sınır.
// Bütün hesab tam ədədlərlədir ki, telefon və server eyni nəticəni alsın. Mobildə eyni qayda: plateTower.ts.
public static class PlateTower
{
    // Oyun növü — rekord yalnız eyni oyunun nəticələri ilə müqayisə olunur.
    public const int Kind = 2;
    public const int FieldWidth = 1000;
    // Bu qədər sürüşmə "düz" sayılır: boşqab sınmır.
    public const int PerfectTolerance = 20;
    // Ardıcıl bu qədər düz boşqabdan sonra qüllə bir az genişlənir.
    public const int PerfectStreak = 3;
    public const int StreakGrowth = 24;
    public const int MaxPlates = 150;
    private const int PointsPerLevel = 25;
    // İnsan bundan tez toxuna bilməz — tez gəlirsə, proqram göndərir.
    private const int MinDropMs = 120;
    private const int MaxDropMs = 120_000;

    private sealed record LevelRule(int BaseWidth, int Speed, int Target);

    private static readonly LevelRule[] Levels =
    [
        new(420, 520, 15),
        new(400, 580, 17),
        new(380, 640, 19),
        new(350, 700, 20),
        new(320, 760, 21),
    ];

    // Balans çoxaldıqca oyun çətinləşir: hər 25 bal bir səviyyə.
    public static int LevelFor(int points) => Math.Clamp(1 + Math.Max(0, points) / PointsPerLevel, 1, Levels.Length);

    public static int TargetFor(int level) => Rule(level).Target;

    public static int BaseWidthFor(int level) => Rule(level).BaseWidth;

    // Hər boşqabın sürəti (saniyədə vahid) və hansı tərəfdən gəldiyi; yuxarı qalxdıqca sürətlənir.
    public static IReadOnlyList<PlateDto> BuildPlates(int seed, int level)
    {
        var rule = Rule(level);
        var random = new Random(seed); // sabit seed ilə ardıcıllıq həmişə eynidir
        return Enumerable.Range(0, MaxPlates)
            .Select(index =>
            {
                var speed = rule.Speed * (100 + Math.Min(index, 25) * 4) / 100 * random.Next(90, 111) / 100;
                return new PlateDto(speed, random.Next(2) == 1);
            })
            .ToArray();
    }

    // drops — hər boşqab görünəndən neçə millisaniyə sonra buraxılıb. Mümkün olmayan oyun ArgumentException atır.
    public static int Replay(int seed, int level, IReadOnlyList<int> drops)
    {
        if (drops.Count > MaxPlates || drops.Any(time => time is < MinDropMs or > MaxDropMs))
            throw new ArgumentException("Oyunun nəticəsi düzgün deyil.");

        var plates = BuildPlates(seed, level);
        var baseWidth = BaseWidthFor(level);
        var width = baseWidth;
        var left = (FieldWidth - width) / 2;
        var streak = 0;

        for (var index = 0; index < drops.Count; index++)
        {
            var dropped = PositionAt(plates[index], width, drops[index]);
            var delta = dropped - left;
            if (Math.Abs(delta) <= PerfectTolerance)
            {
                streak++;
                if (streak % PerfectStreak == 0 && width < baseWidth)
                {
                    var grown = Math.Min(baseWidth, width + StreakGrowth);
                    left = Math.Clamp(left - (grown - width) / 2, 0, FieldWidth - grown);
                    width = grown;
                }
                continue;
            }

            streak = 0;
            var overlap = width - Math.Abs(delta);
            if (overlap <= 0)
            {
                // Boşqab düşdü — oyun bitdi; bundan sonra toxunuş ola bilməz.
                if (index != drops.Count - 1) throw new ArgumentException("Oyunun nəticəsi düzgün deyil.");
                return index;
            }
            left = Math.Max(left, dropped);
            width = overlap;
        }
        return drops.Count;
    }

    // Boşqabın sol kənarı: 0 ilə FieldWidth−width arasında gedib-gəlir.
    private static int PositionAt(PlateDto plate, int width, int time)
    {
        var range = FieldWidth - width;
        var travelled = (int)(((plate.FromRight ? range : 0) + (long)plate.Speed * time / 1000) % (2 * range));
        return travelled <= range ? travelled : 2 * range - travelled;
    }

    private static LevelRule Rule(int level) => Levels[Math.Clamp(level, 1, Levels.Length) - 1];
}
