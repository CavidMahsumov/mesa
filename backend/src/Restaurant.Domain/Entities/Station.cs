namespace Restaurant.Domain.Entities;

// Hazırlama məntəqəsi (Bar, Qəlyan...). Əsas mətbəx DB-də sətir deyil: StationId = null.
public class Station
{
    public const int NameMaxLength = 80;
    public const int IconMaxLength = 16;

    public Guid Id { get; private set; }
    public Guid TenantId { get; private set; }
    public string Name { get; private set; } = null!;
    public string? Icon { get; private set; }
    public bool IsActive { get; private set; }
    public DateTimeOffset CreatedAt { get; private set; }
    public DateTimeOffset? UpdatedAt { get; private set; }

    private Station() { } // EF Core üçün

    public Station(Guid tenantId, string name, string? icon = null)
    {
        if (tenantId == Guid.Empty)
            throw new ArgumentException("Tenant ID boş ola bilməz.", nameof(tenantId));

        Id = Guid.NewGuid();
        TenantId = tenantId;
        SetDetails(name, icon);
        IsActive = true;
        CreatedAt = DateTimeOffset.UtcNow;
    }

    public void Update(string name, string? icon)
    {
        SetDetails(name, icon);
        UpdatedAt = DateTimeOffset.UtcNow;
    }

    public void SetActive(bool isActive)
    {
        IsActive = isActive;
        UpdatedAt = DateTimeOffset.UtcNow;
    }

    private void SetDetails(string name, string? icon)
    {
        if (string.IsNullOrWhiteSpace(name))
            throw new ArgumentException("Məntəqənin adı boş ola bilməz.", nameof(name));

        var trimmedName = name.Trim();
        if (trimmedName.Length > NameMaxLength)
            throw new ArgumentException(
                $"Məntəqənin adı {NameMaxLength} simvoldan uzun ola bilməz.", nameof(name));

        var trimmedIcon = string.IsNullOrWhiteSpace(icon) ? null : icon.Trim();
        if (trimmedIcon is not null && trimmedIcon.Length > IconMaxLength)
            throw new ArgumentException(
                $"İkon {IconMaxLength} simvoldan uzun ola bilməz.", nameof(icon));

        Name = trimmedName;
        Icon = trimmedIcon;
    }
}
