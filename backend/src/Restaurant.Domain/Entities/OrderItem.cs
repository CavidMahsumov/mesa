using System;
using Restaurant.Domain.Enums;

namespace Restaurant.Domain.Entities;

public class OrderItem
{
    public Guid Id { get; private set; }
    public Guid TenantId { get; private set; }
    public Guid RestaurantOrderId { get; private set; }
    public Guid MenuItemId { get; private set; }
    public string MenuItemName { get; private set; } = null!;
    public decimal UnitPrice { get; private set; }
    public int Quantity { get; private set; }
    public KitchenStatus KitchenStatus { get; private set; }
    public DateTimeOffset SentToKitchenAt { get; private set; }
    public DateTimeOffset? ReadyAt { get; private set; }
    public string? Notes { get; private set; }
    public DateTimeOffset? CancelledAt { get; private set; }
    // Sifariş anında təyin olunan məntəqə; null = əsas mətbəx
    public Guid? StationId { get; private set; }

    private OrderItem() { } // EF Core üçün

    internal OrderItem(
        Guid tenantId,
        Guid restaurantOrderId,
        Guid menuItemId,
        string menuItemName,
        decimal unitPrice,
        int quantity,
        string? notes,
        Guid? stationId = null)
    {
        if (tenantId == Guid.Empty)
            throw new ArgumentException("Tenant ID cannot be empty.", nameof(tenantId));

        if (restaurantOrderId == Guid.Empty)
            throw new ArgumentException("Order ID cannot be empty.", nameof(restaurantOrderId));
        if (menuItemId == Guid.Empty)
            throw new ArgumentException("Menyu yeməyi ID-si boş ola bilməz.", nameof(menuItemId));

        if (string.IsNullOrWhiteSpace(menuItemName))
            throw new ArgumentException("Yeməyin adı boş ola bilməz.", nameof(menuItemName));

        if (unitPrice < 0)
            throw new ArgumentOutOfRangeException(nameof(unitPrice));

        if (quantity <= 0)
            throw new ArgumentOutOfRangeException(nameof(quantity));

        Id = Guid.NewGuid();
        TenantId = tenantId;
        RestaurantOrderId = restaurantOrderId;
        MenuItemId = menuItemId;
        MenuItemName = menuItemName.Trim();
        UnitPrice = unitPrice;
        Quantity = quantity;
        KitchenStatus = KitchenStatus.Preparing;
        SentToKitchenAt = DateTimeOffset.UtcNow;
        Notes = string.IsNullOrWhiteSpace(notes) ? null : notes.Trim();
        StationId = stationId == Guid.Empty ? null : stationId;
    }

    public void MarkReady()
    {
        if (CancelledAt.HasValue)
            throw new InvalidOperationException(
                "A cancelled order item cannot be marked as ready.");

        if (KitchenStatus == KitchenStatus.Ready)
            return;

        KitchenStatus = KitchenStatus.Ready;
        ReadyAt = DateTimeOffset.UtcNow;
    }
    public void Cancel()
    {
        if (CancelledAt.HasValue)
            throw new InvalidOperationException("Order item is already cancelled.");

        if (KitchenStatus == KitchenStatus.Ready)
            throw new InvalidOperationException(
                "A ready order item cannot be cancelled. Record it as waste instead.");

        CancelledAt = DateTimeOffset.UtcNow;
    }
}

