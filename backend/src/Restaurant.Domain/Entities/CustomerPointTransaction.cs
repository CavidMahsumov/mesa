using System;
using Restaurant.Domain.Enums;

namespace Restaurant.Domain.Entities;

// Müştərinin bir restoranda bal hərəkəti. Balans bu hərəkətlərin cəmidir — ayrıca saxlanmır,
// ona görə eyni anda iki hesab bağlansa da bal itmir və tarixçə ilə balans heç vaxt fərqlənmir.
public class CustomerPointTransaction
{
    public Guid Id { get; private set; }
    public Guid CustomerId { get; private set; }
    public Guid TenantId { get; private set; }
    // Balın qazanıldığı (və ya xərcləndiyi) hesab.
    public Guid? RestaurantOrderId { get; private set; }
    // Hədiyyə kimi alınan (və ya ləğv olunan) yemək sətri; qazanılan balda null.
    public Guid? OrderItemId { get; private set; }
    public PointTransactionType Type { get; private set; }
    // Qazanılanda müsbət, xərclənəndə mənfi.
    public int Points { get; private set; }
    public DateTimeOffset CreatedAt { get; private set; }

    private CustomerPointTransaction() { } // EF Core üçün

    public static CustomerPointTransaction Earned(Guid customerId, Guid tenantId, Guid restaurantOrderId, int points) =>
        ForOrder(customerId, tenantId, restaurantOrderId, PointTransactionType.Earned, points);

    public static CustomerPointTransaction Game(Guid customerId, Guid tenantId, Guid restaurantOrderId, int points) =>
        ForOrder(customerId, tenantId, restaurantOrderId, PointTransactionType.Game, points);

    private static CustomerPointTransaction ForOrder(
        Guid customerId, Guid tenantId, Guid restaurantOrderId, PointTransactionType type, int points)
    {
        if (customerId == Guid.Empty)
            throw new ArgumentException("Müştəri ID boş ola bilməz.", nameof(customerId));
        if (tenantId == Guid.Empty)
            throw new ArgumentException("Tenant ID boş ola bilməz.", nameof(tenantId));
        if (points <= 0)
            throw new ArgumentOutOfRangeException(nameof(points), "Qazanılan bal müsbət olmalıdır.");

        return new CustomerPointTransaction
        {
            Id = Guid.NewGuid(),
            CustomerId = customerId,
            TenantId = tenantId,
            RestaurantOrderId = restaurantOrderId,
            Type = type,
            Points = points,
            CreatedAt = DateTimeOffset.UtcNow,
        };
    }

    public static CustomerPointTransaction Redeemed(Guid customerId, Guid tenantId, Guid restaurantOrderId, Guid orderItemId, int points) =>
        ForItem(customerId, tenantId, restaurantOrderId, orderItemId, PointTransactionType.Redeemed, -EnsurePositive(points));

    public static CustomerPointTransaction Refunded(Guid customerId, Guid tenantId, Guid restaurantOrderId, Guid orderItemId, int points) =>
        ForItem(customerId, tenantId, restaurantOrderId, orderItemId, PointTransactionType.Refunded, EnsurePositive(points));

    private static int EnsurePositive(int points) =>
        points > 0 ? points : throw new ArgumentOutOfRangeException(nameof(points), "Bal müsbət olmalıdır.");

    private static CustomerPointTransaction ForItem(
        Guid customerId, Guid tenantId, Guid restaurantOrderId, Guid orderItemId, PointTransactionType type, int points) =>
        new()
        {
            Id = Guid.NewGuid(),
            CustomerId = customerId,
            TenantId = tenantId,
            RestaurantOrderId = restaurantOrderId,
            OrderItemId = orderItemId,
            Type = type,
            Points = points,
            CreatedAt = DateTimeOffset.UtcNow,
        };
}
