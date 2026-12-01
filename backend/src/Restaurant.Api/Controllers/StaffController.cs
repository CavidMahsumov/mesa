using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Restaurant.Application.Features.Auth;
using Restaurant.Domain.Enums;
using Restaurant.Infrastructure.Features.Stations;
using Restaurant.Infrastructure.Identity;
using Restaurant.Infrastructure.Persistence;
using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;

namespace Restaurant.Api.Controllers;


[ApiController]
[Route("api/staff")]
[Authorize(Roles = "Admin")]
public sealed class StaffController : ControllerBase
{
    private const string AdminRole = "Admin";
    private const string WaiterRole = "Waiter";
    private const string KitchenRole = "Kitchen";
    private static readonly string[] AllowedRoles = [AdminRole, WaiterRole, KitchenRole];

    private readonly RestaurantDbContext _db;
    private readonly UserManager<ApplicationUser> _users;
    private readonly IAuthService _auth;

    public StaffController(RestaurantDbContext db, UserManager<ApplicationUser> users, IAuthService auth)
    {
        _db = db;
        _users = users;
        _auth = auth;
    }

    [HttpGet]
    public async Task<IActionResult> GetAll(CancellationToken ct)
    {
        if (!TryGetTenantId(out var tenantId)) return Forbid();
        var staff = await LoadStaffAsync(tenantId, null, ct);
        return Ok(staff
            .OrderByDescending(x => x.IsActive)
            .ThenBy(x => x.FullName, StringComparer.CurrentCultureIgnoreCase)
            .ToArray());
    }

    [HttpPost]
    public async Task<IActionResult> Create([FromBody] CreateStaffRequest request, CancellationToken ct)
    {
        if (!TryGetTenantId(out var tenantId)) return Forbid();
        if (!await _db.Tenants.AnyAsync(x => x.Id == tenantId && x.IsActive, ct))
            return NotFound(new { message = "Restaurant was not found or is inactive." });
        if (string.IsNullOrWhiteSpace(request.FullName) || string.IsNullOrWhiteSpace(request.Email)
            || string.IsNullOrWhiteSpace(request.Password))
            return BadRequest(new { message = "Ad, email və şifrə mütləqdir." });

        var role = NormalizeRole(request.Role);
        if (role is null) return BadRequest(new { message = "Rol Admin, Waiter və ya Kitchen olmalıdır." });

        var stationId = role == KitchenRole ? request.StationId : null;
        try
        {
            await _db.EnsureActiveStationAsync(tenantId, stationId, ct);
        }
        catch (ArgumentException exception)
        {
            return BadRequest(new { message = exception.Message });
        }

        var email = request.Email.Trim();
        if (await _users.Users.AnyAsync(x => x.TenantId == tenantId && x.NormalizedEmail == _users.NormalizeEmail(email), ct))
            return Conflict(new { message = "A user with this email already exists in this restaurant." });

        var user = new ApplicationUser
        {
            UserName = $"{tenantId:N}_{Guid.NewGuid():N}",
            Email = email,
            EmailConfirmed = true,
            FullName = request.FullName.Trim(),
            TenantId = tenantId,
            IsActive = true,
            StationId = stationId
        };
        var created = await _users.CreateAsync(user, request.Password);
        if (!created.Succeeded)
            return BadRequest(new { message = JoinErrors(created) });

        var assigned = await _users.AddToRoleAsync(user, role);
        if (!assigned.Succeeded)
        {
            await _users.DeleteAsync(user);
            return StatusCode(500, new { message = $"Could not assign the {role} role." });
        }

        return StatusCode(StatusCodes.Status201Created, await GetStaffAsync(tenantId, user.Id, ct));
    }

    [HttpPut("{userId:guid}/role")]
    public async Task<IActionResult> SetRole(Guid userId, [FromBody] SetStaffRoleRequest request, CancellationToken ct)
    {
        if (!TryGetTenantId(out var tenantId) || !TryGetUserId(out var callerId)) return Forbid();
        var user = await FindUserAsync(tenantId, userId, ct);
        if (user is null) return NotFound(new { message = "İşçi tapılmadı." });

        var role = NormalizeRole(request.Role);
        if (role is null) return BadRequest(new { message = "Rol Admin, Waiter və ya Kitchen olmalıdır." });

        var stationId = role == KitchenRole ? request.StationId : null;
        try
        {
            await _db.EnsureActiveStationAsync(tenantId, stationId, ct);
        }
        catch (ArgumentException exception)
        {
            return BadRequest(new { message = exception.Message });
        }

        var currentRoles = await _users.GetRolesAsync(user);
        var isAdmin = currentRoles.Contains(AdminRole);
        if (isAdmin && role != AdminRole)
        {
            if (user.Id == callerId)
                return Conflict(new { message = "Öz Admin rolunuzu dəyişə bilməzsiniz." });
            if (user.IsActive && await CountActiveAdminsAsync(tenantId, ct) <= 1)
                return Conflict(new { message = "Sonuncu aktiv Admini dəyişmək olmaz." });
        }

        // Köhnə rolları silib yenisini veririk ki, istifadəçinin tam bir rolu olsun.
        var toRemove = currentRoles.Where(x => x != role).ToArray();
        if (toRemove.Length > 0)
        {
            var removed = await _users.RemoveFromRolesAsync(user, toRemove);
            if (!removed.Succeeded) return BadRequest(new { message = JoinErrors(removed) });
        }
        if (!currentRoles.Contains(role))
        {
            var added = await _users.AddToRoleAsync(user, role);
            if (!added.Succeeded) return BadRequest(new { message = JoinErrors(added) });
        }

        user.StationId = stationId;
        var updated = await _users.UpdateAsync(user);
        if (!updated.Succeeded) return BadRequest(new { message = JoinErrors(updated) });

        return Ok(await GetStaffAsync(tenantId, user.Id, ct));
    }

    [HttpPut("{userId:guid}/active")]
    public async Task<IActionResult> SetActive(Guid userId, [FromBody] SetStaffActiveRequest request, CancellationToken ct)
    {
        if (!TryGetTenantId(out var tenantId) || !TryGetUserId(out var callerId)) return Forbid();
        var user = await FindUserAsync(tenantId, userId, ct);
        if (user is null) return NotFound(new { message = "İşçi tapılmadı." });

        if (!request.IsActive && user.IsActive)
        {
            if (user.Id == callerId)
                return Conflict(new { message = "Özünüzü passiv edə bilməzsiniz." });
            if (await _users.IsInRoleAsync(user, AdminRole) && await CountActiveAdminsAsync(tenantId, ct) <= 1)
                return Conflict(new { message = "Sonuncu aktiv Admini passiv etmək olmaz." });
        }

        user.IsActive = request.IsActive;
        var updated = await _users.UpdateAsync(user);
        if (!updated.Succeeded) return BadRequest(new { message = JoinErrors(updated) });
        if (!request.IsActive)
            await _auth.RevokeAllForUserAsync(user.Id);
        return Ok(await GetStaffAsync(tenantId, user.Id, ct));
    }

    // Ofisiant növbəni açmağı/bağlamağı unudubsa, admin düzəldir.
    [HttpPut("{userId:guid}/shift")]
    public async Task<IActionResult> SetShift(Guid userId, [FromBody] SetShiftRequest request, CancellationToken ct)
    {
        if (!TryGetTenantId(out var tenantId)) return Forbid();
        var user = await FindUserAsync(tenantId, userId, ct);
        if (user is null || !await _users.IsInRoleAsync(user, WaiterRole)) return NotFound(new { message = "Ofisiant tapılmadı." });
        if (!request.OnShift && await ShiftController.HasOpenOrdersAsync(_db, tenantId, userId, ct))
            return Conflict(new { message = "Ofisiantın açıq masası var. Əvvəlcə masanı başqasına ötür." });

        user.IsOnShift = request.OnShift;
        var updated = await _users.UpdateAsync(user);
        if (!updated.Succeeded) return BadRequest(new { message = JoinErrors(updated) });
        return Ok(await GetStaffAsync(tenantId, user.Id, ct));
    }

    [HttpPut("{userId:guid}/password")]
    public async Task<IActionResult> SetPassword(Guid userId, [FromBody] SetStaffPasswordRequest request, CancellationToken ct)
    {
        if (!TryGetTenantId(out var tenantId)) return Forbid();
        var user = await FindUserAsync(tenantId, userId, ct);
        if (user is null) return NotFound(new { message = "İşçi tapılmadı." });
        if (string.IsNullOrWhiteSpace(request.Password))
            return BadRequest(new { message = "Şifrə boş ola bilməz." });

        // Əvvəlcə yoxlayırıq ki, köhnə şifrə silinib yenisi alınmasa istifadəçi şifrəsiz qalmasın.
        var errors = new List<string>();
        foreach (var validator in _users.PasswordValidators)
        {
            var result = await validator.ValidateAsync(_users, user, request.Password);
            if (!result.Succeeded) errors.AddRange(result.Errors.Select(x => x.Description));
        }
        if (errors.Count > 0) return BadRequest(new { message = string.Join(" ", errors) });

        if (await _users.HasPasswordAsync(user))
        {
            var removed = await _users.RemovePasswordAsync(user);
            if (!removed.Succeeded) return BadRequest(new { message = JoinErrors(removed) });
        }
        var added = await _users.AddPasswordAsync(user, request.Password);
        await _auth.RevokeAllForUserAsync(user.Id);
        if (!added.Succeeded) return BadRequest(new { message = JoinErrors(added) });

        return NoContent();
    }

    private Task<ApplicationUser?> FindUserAsync(Guid tenantId, Guid userId, CancellationToken ct) =>
        _users.Users.SingleOrDefaultAsync(x => x.Id == userId && x.TenantId == tenantId, ct);

    private Task<int> CountActiveAdminsAsync(Guid tenantId, CancellationToken ct) =>
        (from user in _db.Users
         join userRole in _db.UserRoles on user.Id equals userRole.UserId
         join role in _db.Roles on userRole.RoleId equals role.Id
         where user.TenantId == tenantId && user.IsActive && role.Name == AdminRole
         select user.Id).Distinct().CountAsync(ct);

    private async Task<StaffDto> GetStaffAsync(Guid tenantId, Guid userId, CancellationToken ct) =>
        (await LoadStaffAsync(tenantId, userId, ct)).Single();

    private async Task<IReadOnlyList<StaffDto>> LoadStaffAsync(Guid tenantId, Guid? onlyUserId, CancellationToken ct)
    {
        var users = await _db.Users.AsNoTracking()
            .Where(x => x.TenantId == tenantId && (!onlyUserId.HasValue || x.Id == onlyUserId.Value))
            .Select(x => new { x.Id, x.FullName, x.Email, x.StationId, x.IsActive, x.IsOnShift })
            .ToListAsync(ct);
        var userIds = users.Select(x => x.Id).ToArray();

        var rolesByUser = (await (
                from userRole in _db.UserRoles
                join role in _db.Roles on userRole.RoleId equals role.Id
                where userIds.Contains(userRole.UserId)
                select new { userRole.UserId, role.Name })
            .ToListAsync(ct))
            .GroupBy(x => x.UserId)
            .ToDictionary(x => x.Key, x => x.Select(r => r.Name!).ToArray());

        var openOrders = await _db.RestaurantOrders.AsNoTracking()
            .Where(x => x.TenantId == tenantId && x.Status == OrderStatus.Open && userIds.Contains(x.WaiterId))
            .GroupBy(x => x.WaiterId)
            .Select(x => new { WaiterId = x.Key, Count = x.Count() })
            .ToDictionaryAsync(x => x.WaiterId, x => x.Count, ct);

        var stationNames = await _db.Stations.AsNoTracking()
            .Where(x => x.TenantId == tenantId)
            .ToDictionaryAsync(x => x.Id, x => x.Name, ct);

        return users.Select(user =>
        {
            var role = PickRole(rolesByUser.GetValueOrDefault(user.Id) ?? []);
            // Mətbəx işçisi üçün null = əsas mətbəx; digər rollarda məntəqə yoxdur.
            Guid? stationId = role == KitchenRole ? user.StationId : null;
            string? stationName = role != KitchenRole
                ? null
                : stationId.HasValue && stationNames.TryGetValue(stationId.Value, out var name)
                    ? name
                    : StationGuard.MainKitchenName;

            return new StaffDto(
                user.Id,
                user.FullName,
                user.Email ?? string.Empty,
                role,
                stationId,
                stationName,
                user.IsActive,
                openOrders.GetValueOrDefault(user.Id),
                user.IsOnShift);
        }).ToArray();
    }

    // Köhnə istifadəçilərdə bir neçə rol ola bilər: ən güclüsü göstərilir.
    private static string PickRole(string[] roles) =>
        roles.Contains(AdminRole) ? AdminRole
        : roles.Contains(KitchenRole) ? KitchenRole
        : WaiterRole;

    private static string? NormalizeRole(string? role) =>
        AllowedRoles.FirstOrDefault(x => string.Equals(x, role?.Trim(), StringComparison.OrdinalIgnoreCase));

    private static string JoinErrors(IdentityResult result) =>
        string.Join(" ", result.Errors.Select(x => x.Description));

    private bool TryGetTenantId(out Guid tenantId) =>
        Guid.TryParse(User.FindFirstValue("tenant_id"), out tenantId);

    private bool TryGetUserId(out Guid userId) =>
        Guid.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier)
            ?? User.FindFirstValue(JwtRegisteredClaimNames.Sub), out userId);
}

public sealed record StaffDto(
    Guid Id,
    string FullName,
    string Email,
    string Role,
    Guid? StationId,
    string? StationName,
    bool IsActive,
    int OpenOrderCount,
    // Yalnız ofisiant üçün mənalıdır.
    bool IsOnShift);

public sealed record CreateStaffRequest(string FullName, string Email, string Password, string Role, Guid? StationId = null);

public sealed record SetStaffRoleRequest(string Role, Guid? StationId = null);

public sealed record SetStaffActiveRequest(bool IsActive);

public sealed record SetStaffPasswordRequest(string Password);
