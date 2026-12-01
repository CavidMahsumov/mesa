using Microsoft.AspNetCore.Identity;
using Restaurant.Domain.Entities;

namespace Restaurant.Infrastructure.Identity;

public class ApplicationUser : IdentityUser<Guid>
{
    public Guid TenantId { get; set; }
    public Tenant Tenant { get; set; } = null!;
    public string FullName { get; set; } = string.Empty;
    public bool IsActive { get; set; } = true;
    // Yalnız Kitchen rolu üçün: null = əsas mətbəx
    public Guid? StationId { get; set; }
    // Yalnız ofisiant üçün: növbədə deyilsə, müştəri sifarişi və rezerv ona verilmir, masa da ötürülmür.
    public bool IsOnShift { get; set; } = true;
}