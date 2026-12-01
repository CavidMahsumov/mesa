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
    // Hazır yemək silinibsə (yerə düşüb, geri qaytarılıb...) səbəbi; adi ləğvdə null.
    public const int WasteReasonMaxLength = 200;
    public string? WasteReason { get; private set; }
    // Ofisiant yeməyi masaya verəndə yazılır.
    public DateTimeOffset? ServedAt { get; private set; }
    // Sifariş anında təyin olunan məntəqə; null = əsas mətbəx
    public Guid? StationId { get; private set; }
    public Guid? OrderedByCustomerId
    {
        get; private set;
    }
    // Yemək balla alınıbsa, xərclənən bal (qiyməti 0 ₼ olur); adi yeməkdə 0.
    public int RedeemedPoints { get; private set; }

    private OrderItem() { } // EF Core üçün

    internal OrderItem(
        Guid tenantId,
        Guid restaurantOrderId,
        Guid menuItemId,
        string menuItemName,
        decimal unitPrice,
        int quantity,
        string? notes,
        Guid? stationId = null,
        Guid? orderedByCustomerId = null,
        int redeemedPoints = 0)
    {
        if (redeemedPoints < 0)
            throw new ArgumentOutOfRangeException(nameof(redeemedPoints));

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
        OrderedByCustomerId = orderedByCustomerId;
        RedeemedPoints = redeemedPoints;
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

    // Hazır yeməyi hesabdan çıxarır; ərzaq artıq işlənib, anbara qayıtmır.
    public void WriteOff(string reason)
    {
        if (CancelledAt.HasValue)
            throw new InvalidOperationException("Bu yemək artıq ləğv olunub.");
        if (KitchenStatus != KitchenStatus.Ready)
            throw new InvalidOperationException("Yalnız hazır yemək itki kimi silinir. Hazır olmayan yeməyi ləğv et.");
        if (string.IsNullOrWhiteSpace(reason) || reason.Trim().Length > WasteReasonMaxLength)
            throw new ArgumentException($"Səbəb yazılmalıdır (ən çox {WasteReasonMaxLength} simvol).");

        WasteReason = reason.Trim();
        CancelledAt = DateTimeOffset.UtcNow;
    }

    public void SetServed(bool served)
    {
        if (CancelledAt.HasValue || KitchenStatus != KitchenStatus.Ready)
            throw new InvalidOperationException("Yalnız hazır yemək masaya verilə bilər.");

        ServedAt = served ? ServedAt ?? DateTimeOffset.UtcNow : null;
    }

    // Səhv məntəqəyə düşən yemək (məs. içki mətbəxə) başqa məntəqəyə ötürülür.
    public void MoveToStation(Guid? stationId)
    {
        if (CancelledAt.HasValue || KitchenStatus == KitchenStatus.Ready)
            throw new InvalidOperationException("Hazır və ya ləğv olunmuş yemək ötürülmür.");

        StationId = stationId;
    }
}

