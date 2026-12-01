using System;
using System.Collections.Generic;
using System.Linq;
using Restaurant.Domain.Enums;

namespace Restaurant.Domain.Entities;

// Müştərinin masa rezervasiyası. Yemək seçilməyibsə depozit, seçilibsə hesabın faizi qabaqcadan ödənilir.
public class Reservation
{
    public const int NotesMaxLength = 300;
    private readonly List<ReservationItem> _items = new();

    public Guid Id { get; private set; }
    public Guid TenantId { get; private set; }
    public Guid CustomerId { get; private set; }
    public Guid TableId { get; private set; }
    public int PartySize { get; private set; }
    public DateTimeOffset StartsAt { get; private set; }
    // null = vaxtsız: hesab bağlanana qədər masa tutulur.
    public DateTimeOffset? EndsAt { get; private set; }
    public ReservationStatus Status { get; private set; }
    public string? Notes { get; private set; }
    public DateTimeOffset CreatedAt { get; private set; }
    public DateTimeOffset? SeatedAt { get; private set; }
    public DateTimeOffset? CancelledAt { get; private set; }

    // Bu vaxta qədər ləğv olunsa, pul qaytarılır. Rezerv anındakı qayda saxlanır — sonra ayar dəyişsə də pozulmur.
    public DateTimeOffset FreeCancelUntil { get; private set; }
    public decimal PaidAmount { get; private set; }
    public decimal RefundedAmount { get; private set; }
    public ReservationPaymentStatus PaymentStatus { get; private set; }
    public string PaymentProvider { get; private set; } = null!;
    public string PaymentReference { get; private set; } = null!;

    public Guid? RestaurantOrderId { get; private set; }
    public DateTimeOffset? SentToKitchenAt { get; private set; }
    // Əvvəlcədən seçilən yeməklər mətbəxə göndərilə bilməyəndə səbəbi (masa tutulub, ərzaq bitib...).
    public string? KitchenIssue { get; private set; }

    public IReadOnlyCollection<ReservationItem> Items => _items.AsReadOnly();
    public decimal ItemsTotal => _items.Sum(item => item.UnitPrice * item.Quantity);
    public bool IsActive => Status is ReservationStatus.Confirmed or ReservationStatus.Seated;

    private Reservation() { } // EF Core üçün

    public Reservation(
        Guid tenantId,
        Guid customerId,
        Guid tableId,
        int partySize,
        DateTimeOffset startsAt,
        DateTimeOffset? endsAt,
        DateTimeOffset freeCancelUntil,
        string? notes)
    {
        if (tenantId == Guid.Empty) throw new ArgumentException("Tenant ID boş ola bilməz.", nameof(tenantId));
        if (customerId == Guid.Empty) throw new ArgumentException("Müştəri ID boş ola bilməz.", nameof(customerId));
        if (tableId == Guid.Empty) throw new ArgumentException("Masa ID boş ola bilməz.", nameof(tableId));
        if (partySize < 1) throw new ArgumentOutOfRangeException(nameof(partySize), "Nəfər sayı ən azı 1 olmalıdır.");
        if (endsAt <= startsAt) throw new ArgumentException("Bitmə vaxtı başlanğıcdan sonra olmalıdır.", nameof(endsAt));

        Id = Guid.NewGuid();
        TenantId = tenantId;
        CustomerId = customerId;
        TableId = tableId;
        PartySize = partySize;
        StartsAt = startsAt.ToUniversalTime();
        EndsAt = endsAt?.ToUniversalTime();
        FreeCancelUntil = freeCancelUntil.ToUniversalTime();
        Notes = string.IsNullOrWhiteSpace(notes) ? null : notes.Trim();
        if (Notes?.Length > NotesMaxLength)
            throw new ArgumentException($"Qeyd {NotesMaxLength} simvoldan uzun ola bilməz.", nameof(notes));
        Status = ReservationStatus.Confirmed;
        CreatedAt = DateTimeOffset.UtcNow;
    }

    public void AddItem(Guid menuItemId, string menuItemName, decimal unitPrice, int quantity, string? notes) =>
        _items.Add(new ReservationItem(Id, menuItemId, menuItemName, unitPrice, quantity, notes));

    public void RecordPayment(decimal amount, string provider, string reference)
    {
        if (amount < 0) throw new ArgumentOutOfRangeException(nameof(amount));
        PaidAmount = amount;
        PaymentStatus = ReservationPaymentStatus.Paid;
        PaymentProvider = provider;
        PaymentReference = reference;
    }

    public bool CanRefundOnCancel(DateTimeOffset now) => now <= FreeCancelUntil;

    public void Cancel(DateTimeOffset now, bool refunded)
    {
        EnsureActive();
        if (RestaurantOrderId.HasValue)
            throw new InvalidOperationException("Bu rezervin açıq hesabı var. Əvvəlcə hesabı ləğv et.");

        Status = ReservationStatus.Cancelled;
        CancelledAt = now;
        PaymentStatus = refunded ? ReservationPaymentStatus.Refunded : ReservationPaymentStatus.Kept;
        if (refunded) RefundedAmount = PaidAmount;
    }

    public void MarkNoShow()
    {
        EnsureActive();
        if (RestaurantOrderId.HasValue)
            throw new InvalidOperationException("Bu rezervin açıq hesabı var. Əvvəlcə hesabı ləğv et.");

        Status = ReservationStatus.NoShow;
        PaymentStatus = ReservationPaymentStatus.Kept;
    }

    public void Seat(DateTimeOffset now)
    {
        if (Status != ReservationStatus.Confirmed)
            throw new InvalidOperationException("Yalnız gözlənilən rezerv üçün \"gəldi\" qeyd oluna bilər.");
        Status = ReservationStatus.Seated;
        SeatedAt = now;
    }

    // Admin: uzatmaq, qısaltmaq və ya vaxtsız (null) etmək.
    public void ChangeEnd(DateTimeOffset? endsAt)
    {
        EnsureActive();
        if (endsAt <= StartsAt)
            throw new InvalidOperationException("Bitmə vaxtı başlanğıcdan sonra olmalıdır.");
        EndsAt = endsAt?.ToUniversalTime();
    }

    public void AttachOrder(Guid orderId)
    {
        EnsureActive();
        RestaurantOrderId = orderId;
    }

    // Hesab ləğv olundu: rezerv qalır və yeni hesaba bağlana bilər.
    public void DetachOrder() => RestaurantOrderId = null;

    public void MarkSentToKitchen(DateTimeOffset now)
    {
        SentToKitchenAt = now;
        KitchenIssue = null;
    }

    public void ReportKitchenIssue(string issue) =>
        KitchenIssue = issue.Length > 300 ? issue[..300] : issue;

    // Hesab bağlandı: masa dərhal boşalır, ödənilən məbləğ hesabdan çıxılıb.
    public void CompleteWithBill(DateTimeOffset now, decimal usedAmount)
    {
        EnsureActive();
        Finish(now);
        PaymentStatus = ReservationPaymentStatus.Applied;
        RefundedAmount = PaidAmount - usedAmount;
    }

    // Müştəri gəlib, amma sifariş verməyib və vaxt bitib.
    public void ExpireSeated(DateTimeOffset now)
    {
        EnsureActive();
        Finish(now);
        PaymentStatus = ReservationPaymentStatus.Kept;
    }

    private void Finish(DateTimeOffset now)
    {
        Status = ReservationStatus.Completed;
        // Vaxtından əvvəl hesab bağlana bilər (yeməklər gəlişdən əvvəl göndərilib) — bitmə başlanğıcdan əvvəl olmasın.
        EndsAt = now > StartsAt ? now : StartsAt;
    }

    private void EnsureActive()
    {
        if (!IsActive)
            throw new InvalidOperationException("Bu rezerv artıq bağlanıb və ya ləğv olunub.");
    }
}

public class ReservationItem
{
    public Guid Id { get; private set; }
    public Guid ReservationId { get; private set; }
    public Guid MenuItemId { get; private set; }
    public string MenuItemName { get; private set; } = null!;
    // Rezerv anındakı qiymət — menyu sonra dəyişsə də müştəri bu qiyməti ödəyir.
    public decimal UnitPrice { get; private set; }
    public int Quantity { get; private set; }
    public string? Notes { get; private set; }

    private ReservationItem() { } // EF Core üçün

    internal ReservationItem(Guid reservationId, Guid menuItemId, string menuItemName, decimal unitPrice, int quantity, string? notes)
    {
        if (quantity <= 0) throw new ArgumentOutOfRangeException(nameof(quantity));
        if (unitPrice < 0) throw new ArgumentOutOfRangeException(nameof(unitPrice));

        Id = Guid.NewGuid();
        ReservationId = reservationId;
        MenuItemId = menuItemId;
        MenuItemName = menuItemName;
        UnitPrice = unitPrice;
        Quantity = quantity;
        Notes = string.IsNullOrWhiteSpace(notes) ? null : notes.Trim();
        if (Notes?.Length > 200) throw new ArgumentException("Yeməyin qeydi 200 simvoldan uzun ola bilməz.", nameof(notes));
    }
}
