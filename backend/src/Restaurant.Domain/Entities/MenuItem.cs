using System;

namespace Restaurant.Domain.Entities;

public class MenuItem
{
    public Guid Id { get; private set; }
    public Guid TenantId { get; private set; }
    public Guid MenuCategoryId { get; private set; }
    public string Name { get; private set; } = null!;
    public string? Description { get; private set; }
    public decimal Price { get; private set; }
    public string? ImageUrl { get; private set; }
    public bool IsAvailable { get; private set; }
    public bool IsActive { get; private set; }
    // null = kateqoriyanın məntəqəsi
    public Guid? StationId { get; private set; }
    // Hədiyyə qiyməti (balla); null = bu yemək balla alınmır.
    public const int MaxRewardPoints = 100000;
    public int? RewardPoints { get; private set; }
    public DateTimeOffset CreatedAt { get; private set; }
    public DateTimeOffset? UpdatedAt { get; private set; }

    private MenuItem() { } // EF Core üçün

    public MenuItem(
        Guid tenantId,
        Guid menuCategoryId,
        string name,
        decimal price,
        string? description = null,
        string? imageUrl = null)
    {
        if (tenantId == Guid.Empty)
            throw new ArgumentException("Tenant ID cannot be empty.", nameof(tenantId));

        if (menuCategoryId == Guid.Empty)
            throw new ArgumentException("Category ID cannot be empty.", nameof(menuCategoryId));

        if (string.IsNullOrWhiteSpace(name))
            throw new ArgumentException("Item name cannot be empty.", nameof(name));

        if (price < 0)
            throw new ArgumentOutOfRangeException(nameof(price), "Price cannot be negative.");

        Id = Guid.NewGuid();
        TenantId = tenantId;
        MenuCategoryId = menuCategoryId;
        Name = name.Trim();
        Description = NormalizeOptionalText(description);
        Price = price;
        ImageUrl = NormalizeOptionalText(imageUrl);
        IsAvailable = true;
        IsActive = true;
        CreatedAt = DateTimeOffset.UtcNow;
    }

    public void UpdateDetails(
    Guid menuCategoryId,
    string name,
    decimal price,
    string? description,
    string? imageUrl)
    {
        if (menuCategoryId == Guid.Empty)
            throw new ArgumentException(
                "Category ID cannot be empty.",
                nameof(menuCategoryId));

        if (string.IsNullOrWhiteSpace(name))
            throw new ArgumentException(
                "Item name cannot be empty.",
                nameof(name));

        if (price < 0)
            throw new ArgumentOutOfRangeException(
                nameof(price),
                "Price cannot be negative.");

        MenuCategoryId = menuCategoryId;
        Name = name.Trim();
        Price = price;
        Description = NormalizeOptionalText(description);
        ImageUrl = NormalizeOptionalText(imageUrl);
        UpdatedAt = DateTimeOffset.UtcNow;
    }
    public void SetAvailability(bool isAvailable)
    {
        IsAvailable = isAvailable;
        UpdatedAt = DateTimeOffset.UtcNow;
    }

    public void SetActive(bool isActive)
    {
        IsActive = isActive;
        UpdatedAt = DateTimeOffset.UtcNow;
    }

    public void SetRewardPoints(int? points)
    {
        if (points is < 1 or > MaxRewardPoints)
            throw new ArgumentOutOfRangeException(nameof(points), $"Hədiyyə qiyməti 1–{MaxRewardPoints} bal arasında olmalıdır.");

        RewardPoints = points;
        UpdatedAt = DateTimeOffset.UtcNow;
    }

    public void SetStation(Guid? stationId)
    {
        if (stationId == Guid.Empty)
            throw new ArgumentException("Məntəqə ID-si boş ola bilməz.", nameof(stationId));

        StationId = stationId;
        UpdatedAt = DateTimeOffset.UtcNow;
    }

    private static string? NormalizeOptionalText(string? value) =>
        string.IsNullOrWhiteSpace(value) ? null : value.Trim();
}
