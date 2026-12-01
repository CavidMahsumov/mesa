using System;

namespace Restaurant.Domain.Entities;

// Müştərinin yemək gözləyərkən oynadığı bir oyun. Boşqabların sürəti Seed-dən yaranır: server eyni oyunu yenidən qurub
// müştərinin toxunuşlarını özü yoxlayır — telefonun göndərdiyi xala etibar edilmir.
public class GameSession
{
    public Guid Id { get; private set; }
    public Guid TenantId { get; private set; }
    public Guid CustomerId { get; private set; }
    public Guid RestaurantOrderId { get; private set; }
    // Hansı oyun: rekord yalnız eyni oyunun nəticələri ilə müqayisə olunur.
    public int Kind { get; private set; }
    public int Seed { get; private set; }
    public int Level { get; private set; }
    public DateTimeOffset StartedAt { get; private set; }
    public DateTimeOffset? FinishedAt { get; private set; }
    public int Score { get; private set; }
    public int PointsAwarded { get; private set; }

    private GameSession() { } // EF Core üçün

    public GameSession(Guid tenantId, Guid customerId, Guid restaurantOrderId, int kind, int seed, int level)
    {
        if (tenantId == Guid.Empty) throw new ArgumentException("Tenant ID boş ola bilməz.", nameof(tenantId));
        if (customerId == Guid.Empty) throw new ArgumentException("Müştəri ID boş ola bilməz.", nameof(customerId));
        if (restaurantOrderId == Guid.Empty) throw new ArgumentException("Hesab ID boş ola bilməz.", nameof(restaurantOrderId));

        Id = Guid.NewGuid();
        TenantId = tenantId;
        CustomerId = customerId;
        RestaurantOrderId = restaurantOrderId;
        Kind = kind;
        Seed = seed;
        Level = level;
        StartedAt = DateTimeOffset.UtcNow;
    }

    public void Finish(int score, int pointsAwarded, DateTimeOffset now)
    {
        if (FinishedAt.HasValue)
            throw new InvalidOperationException("Bu oyunun nəticəsi artıq yazılıb.");

        Score = score;
        PointsAwarded = pointsAwarded;
        FinishedAt = now;
    }
}
