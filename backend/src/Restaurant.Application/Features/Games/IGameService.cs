namespace Restaurant.Application.Features.Games;

// Speed — saniyədə neçə vahid gedir (sahənin eni 1000), FromRight — sağ kənardan başlayır.
public sealed record PlateDto(int Speed, bool FromRight);

public sealed record GameStatusDto(
    bool Enabled,
    // Müştərinin bu masada pulla sifarişi var və oynaya bilər.
    bool CanPlay,
    bool IsGuest,
    // Bu hesabdan oyun balı artıq qazanılıb — oynamaq olar, bal yazılmır.
    bool AlreadyAwarded,
    int GamePoints,
    int Level,
    int Target,
    // null — hələ oynamayıb.
    int? Record);

public sealed record GameStartDto(
    Guid SessionId,
    int Level,
    int Target,
    int? Record,
    int FieldWidth,
    int BaseWidth,
    int PerfectTolerance,
    int PerfectStreak,
    int StreakGrowth,
    IReadOnlyList<PlateDto> Plates);

public sealed record GameResultDto(
    int Score,
    int Target,
    bool ReachedTarget,
    bool IsNewRecord,
    int PointsAwarded,
    bool AlreadyAwarded,
    bool IsGuest,
    int Record);

public interface IGameService
{
    Task<GameStatusDto> GetStatusAsync(Guid tenantId, Guid tableId, Guid customerId, CancellationToken cancellationToken = default);

    Task<GameStartDto> StartAsync(Guid tenantId, Guid tableId, Guid customerId, CancellationToken cancellationToken = default);

    // drops — hər boşqab görünəndən neçə millisaniyə sonra buraxılıb. Oyun tapılmasa null.
    Task<GameResultDto?> FinishAsync(Guid customerId, Guid sessionId, IReadOnlyList<int> drops, CancellationToken cancellationToken = default);
}
