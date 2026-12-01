using System;

namespace Restaurant.Domain.Entities;

public class Tenant
{
    public Guid Id { get; private set; }
    public string RestaurantName { get; private set; } = null!;
    public string RestaurantCode { get; private set; } = null!;
    public string? ContactEmail { get; private set; }
    public string? ContactName { get; private set; }
    public bool IsActive { get; private set; }
    public DateTimeOffset CreatedAt { get; private set; }
    public DateTimeOffset? UpdatedAt { get; private set; }
    public bool StockControlEnabled { get; private set; }
    public decimal ServiceChargePercent { get; private set; }
    // Bal sistemi: hesab bağlananda QR ilə sifariş vermiş qeydiyyatlı müştəriyə yazılan bal.
    public const int MaxPointsPerOrder = 1000;
    public bool PointsEnabled { get; private set; }
    public int PointsPerOrder { get; private set; }
    // Yemək gözləyərkən oyun: udan (və ya rekordunu yeniləyən) müştəriyə hər hesabda bir dəfə yazılan bal.
    public bool GameEnabled { get; private set; }
    public int GamePoints { get; private set; }
    // Onlayn rezervasiya: admin özü açır. Rezerv anındakı qaydalar rezervin içində saxlanılır.
    public bool ReservationsEnabled { get; private set; }
    public decimal ReservationDeposit { get; private set; }
    public int ReservationPrepayPercent { get; private set; }
    public int ReservationFreeCancelHours { get; private set; }
    public int ReservationDurationMinutes { get; private set; }
    public int ReservationKitchenLeadMinutes { get; private set; }

    public const int NameMaxLength = 60;
    public const int CodeMinLength = 3;
    public const int CodeMaxLength = 20;

    private Tenant() { }

    public Tenant(
        string restaurantName,
        string restaurantCode,
        string? contactName = null,
        string? contactEmail = null)
    {
        Id = Guid.NewGuid();
        RestaurantName = restaurantName.Trim();
        RestaurantCode = restaurantCode.Trim().ToUpperInvariant();
        ContactName = contactName;
        ContactEmail = contactEmail;
        IsActive = true;
        CreatedAt = DateTimeOffset.UtcNow;
        PointsEnabled = true;
        PointsPerOrder = 5;
        GameEnabled = true;
        GamePoints = 5;
        ReservationDeposit = 10;
        ReservationPrepayPercent = 30;
        ReservationFreeCancelHours = 6;
        ReservationDurationMinutes = 120;
        ReservationKitchenLeadMinutes = 20;
    }

    public static string NormalizeName(string? name)
    {
        var value = name?.Trim() ?? string.Empty;
        if (value.Length is < 2 or > NameMaxLength)
            throw new ArgumentException($"Restoranın adı 2–{NameMaxLength} simvol olmalıdır.");
        return value;
    }

    // Kodu işçilər hər girişdə yazır: yalnız latın hərfi, rəqəm və tire.
    public static string NormalizeCode(string? code)
    {
        var value = code?.Trim().ToUpperInvariant() ?? string.Empty;
        if (value.Length is < CodeMinLength or > CodeMaxLength || value.Any(x => !char.IsAsciiLetterOrDigit(x) && x != '-'))
            throw new ArgumentException($"Restoran kodu {CodeMinLength}–{CodeMaxLength} simvol olmalı, yalnız latın hərfi, rəqəm və tire saxlamalıdır.");
        return value;
    }

    public void Rename(string? name)
    {
        RestaurantName = NormalizeName(name);
        UpdatedAt = DateTimeOffset.UtcNow;
    }

    public void Close()
    {
        IsActive = false;
        UpdatedAt = DateTimeOffset.UtcNow;
    }

    public void SetReservations(
        bool enabled, decimal deposit, int prepayPercent, int freeCancelHours, int durationMinutes, int kitchenLeadMinutes)
    {
        if (deposit is < 0 or > 10000) throw new ArgumentOutOfRangeException(nameof(deposit), "Depozit 0–10000 ₼ arasında olmalıdır.");
        if (prepayPercent is < 0 or > 100) throw new ArgumentOutOfRangeException(nameof(prepayPercent), "Qabaqcadan ödəniş 0–100% arasında olmalıdır.");
        if (freeCancelHours is < 0 or > 168) throw new ArgumentOutOfRangeException(nameof(freeCancelHours), "Ləğv müddəti 0–168 saat arasında olmalıdır.");
        if (durationMinutes is < 30 or > 720) throw new ArgumentOutOfRangeException(nameof(durationMinutes), "Rezerv müddəti 30–720 dəqiqə arasında olmalıdır.");
        if (kitchenLeadMinutes is < 0 or > 240) throw new ArgumentOutOfRangeException(nameof(kitchenLeadMinutes), "Mətbəx bildirişi 0–240 dəqiqə arasında olmalıdır.");

        ReservationsEnabled = enabled;
        ReservationDeposit = decimal.Round(deposit, 2, MidpointRounding.AwayFromZero);
        ReservationPrepayPercent = prepayPercent;
        ReservationFreeCancelHours = freeCancelHours;
        ReservationDurationMinutes = durationMinutes;
        ReservationKitchenLeadMinutes = kitchenLeadMinutes;
        UpdatedAt = DateTimeOffset.UtcNow;
    }

    public void SetPoints(bool enabled, int pointsPerOrder)
    {
        if (pointsPerOrder is < 1 or > MaxPointsPerOrder)
            throw new ArgumentOutOfRangeException(nameof(pointsPerOrder), $"Bal 1–{MaxPointsPerOrder} arasında olmalıdır.");

        PointsEnabled = enabled;
        PointsPerOrder = pointsPerOrder;
        UpdatedAt = DateTimeOffset.UtcNow;
    }

    public void SetGame(bool enabled, int gamePoints)
    {
        if (gamePoints is < 1 or > MaxPointsPerOrder)
            throw new ArgumentOutOfRangeException(nameof(gamePoints), $"Oyun balı 1–{MaxPointsPerOrder} arasında olmalıdır.");

        GameEnabled = enabled;
        GamePoints = gamePoints;
        UpdatedAt = DateTimeOffset.UtcNow;
    }

    public void SetStockControlEnabled(bool enabled)
    {
        StockControlEnabled = enabled;
        UpdatedAt = DateTimeOffset.UtcNow;
    }
    public void SetServiceChargePercent(decimal percent)
    {
        if (percent is < 0 or > 30)
            throw new ArgumentOutOfRangeException(nameof(percent), "Servis haqqı 0–30% arasında olmalıdır.");

        ServiceChargePercent = decimal.Round(percent, 2, MidpointRounding.AwayFromZero);
        UpdatedAt = DateTimeOffset.UtcNow;
    }
}