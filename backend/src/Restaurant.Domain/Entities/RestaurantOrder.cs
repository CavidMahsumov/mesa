using System;
using System.Collections.Generic;
using System.Linq;
using Restaurant.Domain.Enums;

namespace Restaurant.Domain.Entities;

public class RestaurantOrder
{
    private readonly List<OrderItem> _items = new();

    public Guid Id { get; private set; }
    public Guid TenantId { get; private set; }
    public Guid TableId { get; private set; }
    public Guid WaiterId { get; private set; }
    public OrderStatus Status { get; private set; }
    public DateTimeOffset CreatedAt { get; private set; }
    public DateTimeOffset? CompletedAt { get; private set; }
    public string? Notes { get; private set; }
    public bool ServiceChargeApplied { get; private set; }
    public decimal ServiceChargePercent { get; private set; }
    public DiscountType? DiscountType { get; private set; }
    public decimal DiscountValue { get; private set; }
    public Guid? DiscountedByUserId { get; private set; }
    //For TOtal
    public decimal SubtotalAmount { get; private set; }
    public decimal DiscountAmount { get; private set; }
    public decimal ServiceChargeAmount { get; private set; }
    public decimal TotalAmount { get; private set; }
    public decimal CashAmount { get; private set; }
    public decimal CardAmount { get; private set; }
    // Rezervdə qabaqcadan ödənilən məbləğ; hesab bağlananda cəmdən çıxılan hissəsi qalır.
    public Guid? ReservationId { get; private set; }
    public decimal PrepaidAmount { get; private set; }
    public IReadOnlyCollection<OrderItem> Items => _items.AsReadOnly();


    private RestaurantOrder() { } // EF Core üçün

    public RestaurantOrder(Guid tenantId, Guid tableId, Guid waiterId, string? notes = null)
    {
        if (tenantId == Guid.Empty)
            throw new ArgumentException("Tenant ID boş ola bilməz.", nameof(tenantId));

        if (tableId == Guid.Empty)
            throw new ArgumentException("Masa ID boş ola bilməz.", nameof(tableId));

        if (waiterId == Guid.Empty)
            throw new ArgumentException("Ofisiant ID boş ola bilməz.", nameof(waiterId));

        Id = Guid.NewGuid();
        TenantId = tenantId;
        TableId = tableId;
        WaiterId = waiterId;
        Status = OrderStatus.Open;
        CreatedAt = DateTimeOffset.UtcNow;
        Notes = NormalizeOptionalText(notes);
    }

    public OrderItem AddItem(
    Guid menuItemId,
    string menuItemName,
    decimal unitPrice,
    int quantity,
    string? notes = null,
    Guid? stationId = null,
    Guid? orderedByCustomerId = null,
        int redeemedPoints = 0)
    {
        EnsureOpen();

        var item = new OrderItem(
            TenantId,
            Id,
            menuItemId,
            menuItemName,
            unitPrice,
            quantity,
            notes,
            stationId,
            orderedByCustomerId,
            redeemedPoints);

        _items.Add(item);
        return item;
    }

    public void Complete(decimal cashAmount, decimal cardAmount)
    {
        EnsureOpen();

        var activeItems = _items
            .Where(item => !item.CancelledAt.HasValue)
            .ToList();

        if (activeItems.Count == 0)
            throw new InvalidOperationException(
                "An order with no active items cannot be completed.");

        if (activeItems.Any(item => item.KitchenStatus != KitchenStatus.Ready))
            throw new InvalidOperationException(
                "All active order items must be ready before completing the order.");

        if (cashAmount < 0 || cardAmount < 0)
            throw new InvalidOperationException("Ödəniş məbləği mənfi ola bilməz.");

        var totals = CalculateTotals();

        var prepaid = Math.Min(PrepaidAmount, totals.Total);
        var due = totals.Total - prepaid;

        if (cashAmount + cardAmount != due)
            throw new InvalidOperationException(
                $"Nağd və kartın cəmi hesabın məbləğinə ({due:0.00} ₼) bərabər olmalıdır.");

        Status = OrderStatus.Completed;
        SubtotalAmount = totals.Subtotal;
        DiscountAmount = totals.Discount;
        ServiceChargeAmount = totals.ServiceCharge;
        TotalAmount = totals.Total;
        CashAmount = cashAmount;
        CardAmount = cardAmount;
        PrepaidAmount = prepaid;

        CompletedAt = DateTimeOffset.UtcNow;
    }
    public void SetServiceCharge(bool applied, decimal percent)
    {
        EnsureOpen();
        if (percent is < 0 or > 30)
            throw new ArgumentOutOfRangeException(nameof(percent));

        ServiceChargeApplied = applied;
        ServiceChargePercent = applied ? percent : 0;
    }

    public void ApplyDiscount(DiscountType type, decimal value, Guid adminId)
    {
        EnsureOpen();
        if (adminId == Guid.Empty)
            throw new ArgumentException("Admin ID boş ola bilməz.", nameof(adminId));
        if (value <= 0)
            throw new ArgumentOutOfRangeException(nameof(value), "Endirim müsbət olmalıdır.");
        if (type == Enums.DiscountType.Percent && value > 100)
            throw new ArgumentOutOfRangeException(nameof(value), "Faiz 100-dən böyük ola bilməz.");

        DiscountType = type;
        DiscountValue = decimal.Round(value, 2, MidpointRounding.AwayFromZero);
        DiscountedByUserId = adminId;
    }

    public void RemoveDiscount()
    {
        EnsureOpen();
        DiscountType = null;
        DiscountValue = 0;
        DiscountedByUserId = null;
    }

    public OrderTotals CalculateTotals()
    {
        var subtotal = _items
            .Where(item => !item.CancelledAt.HasValue)
            .Sum(item => item.UnitPrice * item.Quantity);

        var discount = DiscountType switch
        {
            Enums.DiscountType.Percent => decimal.Round(subtotal * DiscountValue / 100, 2, MidpointRounding.AwayFromZero),
            Enums.DiscountType.Amount => Math.Min(DiscountValue, subtotal),
            _ => 0m
        };

        var afterDiscount = subtotal - discount;
        var service = ServiceChargeApplied
            ? decimal.Round(afterDiscount * ServiceChargePercent / 100, 2, MidpointRounding.AwayFromZero)
            : 0m;

        return new OrderTotals(subtotal, discount, service, afterDiscount + service);
    }


    // Rezervlə gələn müştərinin hesabı: qabaqcadan ödədiyi məbləğ bu hesabdan çıxılacaq.
    public void AttachReservation(Guid reservationId, decimal prepaidAmount)
    {
        EnsureOpen();
        if (ReservationId.HasValue && ReservationId != reservationId)
            throw new InvalidOperationException("Bu hesab artıq başqa rezervə bağlıdır.");

        ReservationId = reservationId;
        PrepaidAmount = prepaidAmount;
    }

    // Növbə dəyişəndə açıq hesab başqa ofisianta keçir; yeməklər və məbləğ olduğu kimi qalır.
    public void TransferTo(Guid waiterId)
    {
        EnsureOpen();
        if (waiterId == Guid.Empty)
            throw new ArgumentException("Ofisiant ID boş ola bilməz.", nameof(waiterId));

        WaiterId = waiterId;
    }

    public void Cancel()
    {
        EnsureOpen();
        Status = OrderStatus.Cancelled;
        CompletedAt = DateTimeOffset.UtcNow;
    }
    public void CancelItem(Guid orderItemId)
    {
        EnsureOpen();

        var item = _items.FirstOrDefault(x => x.Id == orderItemId);

        if (item is null)
            throw new InvalidOperationException("Order item was not found.");

        item.Cancel();
    }

    public void WriteOffItem(Guid orderItemId, string reason)
    {
        EnsureOpen();

        var item = _items.FirstOrDefault(x => x.Id == orderItemId)
            ?? throw new InvalidOperationException("Order item was not found.");

        item.WriteOff(reason);
    }

    private void EnsureOpen()
    {
        if (Status != OrderStatus.Open)
            throw new InvalidOperationException("Only an open order can be modified.");
    }

    private static string? NormalizeOptionalText(string? value) =>
        string.IsNullOrWhiteSpace(value) ? null : value.Trim();
}

public sealed record OrderTotals(decimal Subtotal, decimal Discount, decimal ServiceCharge, decimal Total);