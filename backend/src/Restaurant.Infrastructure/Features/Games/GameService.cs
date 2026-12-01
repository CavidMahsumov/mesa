using System.Data;
using Microsoft.EntityFrameworkCore;
using Npgsql;
using Restaurant.Application.Features.Games;
using Restaurant.Domain.Entities;
using Restaurant.Domain.Enums;
using Restaurant.Infrastructure.Persistence;

namespace Restaurant.Infrastructure.Features.Games;

public sealed class GameService(RestaurantDbContext dbContext) : IGameService
{
    private const int MaxGamesPerOrder = 50;
    // Nəticə bundan gec gəlsə, sayılmır.
    private static readonly TimeSpan SessionLifetime = TimeSpan.FromMinutes(10);
    // Telefonun və serverin ölçdüyü vaxt arasında yol verilən fərq.
    private static readonly TimeSpan ClockTolerance = TimeSpan.FromMilliseconds(500);

    public async Task<GameStatusDto> GetStatusAsync(
        Guid tenantId, Guid tableId, Guid customerId, CancellationToken cancellationToken = default)
    {
        var tenant = await FindTenantAsync(tenantId, cancellationToken);
        var isGuest = await IsGuestAsync(customerId, cancellationToken);
        var orderId = await FindOrderIdAsync(tenantId, tableId, customerId, cancellationToken);
        var level = await LevelAsync(tenantId, customerId, cancellationToken);
        var enabled = tenant is { PointsEnabled: true, GameEnabled: true };

        return new GameStatusDto(
            enabled,
            enabled && orderId.HasValue,
            isGuest,
            orderId.HasValue && await IsAwardedAsync(customerId, orderId.Value, cancellationToken),
            tenant.GamePoints,
            level,
            PlateTower.TargetFor(level),
            await RecordAsync(tenantId, customerId, cancellationToken));
    }

    public async Task<GameStartDto> StartAsync(
        Guid tenantId, Guid tableId, Guid customerId, CancellationToken cancellationToken = default)
    {
        var tenant = await FindTenantAsync(tenantId, cancellationToken);
        if (tenant is not { PointsEnabled: true, GameEnabled: true })
            throw new InvalidOperationException("Bu restoranda oyun söndürülüb.");

        var orderId = await FindOrderIdAsync(tenantId, tableId, customerId, cancellationToken)
            ?? throw new InvalidOperationException("Oynamaq üçün əvvəlcə bu masadan yemək sifariş et.");
        if (await dbContext.GameSessions.CountAsync(
                x => x.CustomerId == customerId && x.RestaurantOrderId == orderId, cancellationToken) >= MaxGamesPerOrder)
            throw new InvalidOperationException("Bu sifarişdə kifayət qədər oynadın. Növbəti dəfə davam edərsən.");

        var level = await LevelAsync(tenantId, customerId, cancellationToken);
        var record = await RecordAsync(tenantId, customerId, cancellationToken);
        var session = new GameSession(tenantId, customerId, orderId, PlateTower.Kind, Random.Shared.Next(), level);
        dbContext.GameSessions.Add(session);
        await dbContext.SaveChangesAsync(cancellationToken);

        return new GameStartDto(
            session.Id, level, PlateTower.TargetFor(level), record,
            PlateTower.FieldWidth, PlateTower.BaseWidthFor(level), PlateTower.PerfectTolerance,
            PlateTower.PerfectStreak, PlateTower.StreakGrowth, PlateTower.BuildPlates(session.Seed, level));
    }

    public async Task<GameResultDto?> FinishAsync(
        Guid customerId, Guid sessionId, IReadOnlyList<int> drops, CancellationToken cancellationToken = default)
    {
        await using var transaction = await dbContext.Database.BeginTransactionAsync(IsolationLevel.Serializable, cancellationToken);
        try
        {
            var session = await dbContext.GameSessions
                .SingleOrDefaultAsync(x => x.Id == sessionId && x.CustomerId == customerId && x.Kind == PlateTower.Kind, cancellationToken);
            if (session is null) return null;
            if (session.FinishedAt.HasValue)
                throw new InvalidOperationException("Bu oyunun nəticəsi artıq yazılıb.");

            var now = DateTimeOffset.UtcNow;
            var elapsed = now - session.StartedAt;
            if (elapsed > SessionLifetime)
                throw new InvalidOperationException("Oyunun vaxtı keçib. Yenidən başla.");
            // Boşqabların cəmi vaxtı real vaxtdan çox ola bilməz: bir dəqiqəlik oyun 2 saniyəyə göndərilməz.
            if (TimeSpan.FromMilliseconds(drops.Sum(time => (long)time)) > elapsed + ClockTolerance)
                throw new ArgumentException("Oyunun nəticəsi düzgün deyil.");

            var score = PlateTower.Replay(session.Seed, session.Level, drops);
            var target = PlateTower.TargetFor(session.Level);
            var previousRecord = await RecordAsync(session.TenantId, customerId, cancellationToken);
            var reachedTarget = score >= target;
            var isNewRecord = previousRecord.HasValue && score > previousRecord.Value;
            var isGuest = await IsGuestAsync(customerId, cancellationToken);
            var alreadyAwarded = await IsAwardedAsync(customerId, session.RestaurantOrderId, cancellationToken);
            var tenant = await FindTenantAsync(session.TenantId, cancellationToken);
            var orderAlive = await dbContext.RestaurantOrders.AnyAsync(
                x => x.Id == session.RestaurantOrderId && x.Status != OrderStatus.Cancelled, cancellationToken);

            // Rekord ən azı hədəfin yarısı olmalıdır — qəsdən 1, 2, 3 xalla "rekord yeniləmək" bal vermir.
            var won = reachedTarget || (isNewRecord && score * 2 >= target);
            var points = won && !isGuest && !alreadyAwarded && orderAlive
                && tenant is { PointsEnabled: true, GameEnabled: true, GamePoints: > 0 }
                    ? tenant.GamePoints
                    : 0;

            session.Finish(score, points, now);
            if (points > 0)
                dbContext.CustomerPointTransactions.Add(
                    CustomerPointTransaction.Game(customerId, session.TenantId, session.RestaurantOrderId, points));

            await dbContext.SaveChangesAsync(cancellationToken);
            await transaction.CommitAsync(cancellationToken);

            return new GameResultDto(
                score, target, reachedTarget, isNewRecord, points, alreadyAwarded, isGuest, Math.Max(score, previousRecord ?? 0));
        }
        catch (Exception exception) when (IsConflict(exception))
        {
            await transaction.DisposeAsync();
            throw new InvalidOperationException("Nəticə yazılmadı. Yenidən cəhd et.");
        }
    }

    private async Task<Tenant> FindTenantAsync(Guid tenantId, CancellationToken cancellationToken) =>
        await dbContext.Tenants.AsNoTracking().SingleOrDefaultAsync(x => x.Id == tenantId && x.IsActive, cancellationToken)
        ?? throw new InvalidOperationException("Restoran tapılmadı.");

    // Yalnız pulla alınan yemək sayılır: balla alınan hədiyyə ilə oynayıb yenidən bal qazanmaq olmaz.
    private Task<Guid?> FindOrderIdAsync(Guid tenantId, Guid tableId, Guid customerId, CancellationToken cancellationToken) =>
        dbContext.RestaurantOrders.AsNoTracking()
            .Where(order => order.TenantId == tenantId && order.TableId == tableId && order.Status == OrderStatus.Open
                && order.Items.Any(item => item.OrderedByCustomerId == customerId
                    && item.CancelledAt == null && item.RedeemedPoints == 0))
            .OrderBy(order => order.CreatedAt)
            .Select(order => (Guid?)order.Id)
            .FirstOrDefaultAsync(cancellationToken);

    private async Task<bool> IsGuestAsync(Guid customerId, CancellationToken cancellationToken) =>
        !await dbContext.Customers.AnyAsync(x => x.Id == customerId && x.PasswordHash != null, cancellationToken);

    private Task<bool> IsAwardedAsync(Guid customerId, Guid orderId, CancellationToken cancellationToken) =>
        dbContext.CustomerPointTransactions.AnyAsync(
            x => x.CustomerId == customerId && x.RestaurantOrderId == orderId && x.Type == PointTransactionType.Game, cancellationToken);

    private async Task<int> LevelAsync(Guid tenantId, Guid customerId, CancellationToken cancellationToken) =>
        PlateTower.LevelFor(await dbContext.CustomerPointTransactions
            .Where(x => x.CustomerId == customerId && x.TenantId == tenantId)
            .SumAsync(x => x.Points, cancellationToken));

    private Task<int?> RecordAsync(Guid tenantId, Guid customerId, CancellationToken cancellationToken) =>
        dbContext.GameSessions
            .Where(x => x.CustomerId == customerId && x.TenantId == tenantId && x.Kind == PlateTower.Kind && x.FinishedAt != null)
            .MaxAsync(x => (int?)x.Score, cancellationToken);

    private static bool IsConflict(Exception? exception)
    {
        for (; exception is not null; exception = exception.InnerException)
            if (exception is PostgresException { SqlState: PostgresErrorCodes.SerializationFailure or PostgresErrorCodes.UniqueViolation })
                return true;
        return false;
    }
}
