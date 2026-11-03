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