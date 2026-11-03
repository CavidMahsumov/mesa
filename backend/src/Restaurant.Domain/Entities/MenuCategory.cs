namespace Restaurant.Domain.Entities;

public class MenuCategory
{
    public Guid Id { get; private set; }
    public Guid TenantId { get; private set; }
    public string Name { get; private set; } = null!;
    public string? Description { get; private set; }
    public int SortOrder { get; private set; }
    public bool IsActive { get; private set; }
    // null = əsas mətbəx
    public Guid? StationId { get; private set; }
    public DateTimeOffset CreatedAt { get; private set; }
    public DateTimeOffset? UpdatedAt { get; private set; }

    private MenuCategory() { }

    public MenuCategory(
        Guid tenantId,
        string name,
        int sortOrder,
        string? description = null)
    {
        if (tenantId == Guid.Empty)
            throw new ArgumentException(
                "Tenant ID cannot be empty.",
                nameof(tenantId));

        if (string.IsNullOrWhiteSpace(name))
            throw new ArgumentException(
                "Category name cannot be empty.",
                nameof(name));

        if (sortOrder < 1)
            throw new ArgumentOutOfRangeException(
                nameof(sortOrder),
                "Sort order must be greater than zero.");

        Id = Guid.NewGuid();
        TenantId = tenantId;
        Name = name.Trim();
        Description = NormalizeOptionalText(description);
        SortOrder = sortOrder;
        IsActive = true;
        CreatedAt = DateTimeOffset.UtcNow;
    }

    public void UpdateDetails(string name, string? description)
    {
        if (string.IsNullOrWhiteSpace(name))
            throw new ArgumentException(
                "Category name cannot be empty.",
                nameof(name));

        Name = name.Trim();
        Description = NormalizeOptionalText(description);
        UpdatedAt = DateTimeOffset.UtcNow;
    }

    public void ChangeSortOrder(int sortOrder)
    {
        if (sortOrder < 1)
            throw new ArgumentOutOfRangeException(
                nameof(sortOrder),
                "Sort order must be greater than zero.");

        SortOrder = sortOrder;
        UpdatedAt = DateTimeOffset.UtcNow;
    }
    public void SetActive(bool isActive)
    {
        IsActive = isActive;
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