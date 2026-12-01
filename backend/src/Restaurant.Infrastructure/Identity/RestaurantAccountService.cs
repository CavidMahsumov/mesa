using System.Net.Mail;
using System.Security.Cryptography;
using System.Text;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Npgsql;
using Restaurant.Application.Features.Auth;
using Restaurant.Application.Features.Restaurants;
using Restaurant.Domain.Entities;
using Restaurant.Domain.Enums;
using Restaurant.Infrastructure.Persistence;

namespace Restaurant.Infrastructure.Identity;

public sealed class RestaurantAccountService(
    RestaurantDbContext dbContext,
    UserManager<ApplicationUser> users,
    SignInManager<ApplicationUser> signIn,
    RoleManager<IdentityRole<Guid>> roles,
    IAuthService auth) : IRestaurantAccountService
{
    private const string AdminRole = "Admin";
    private static readonly string[] StaffRoles = [AdminRole, "Waiter", "Kitchen"];

    public async Task<RegisterRestaurantResponse> RegisterAsync(
        RegisterRestaurantRequest request, CancellationToken cancellationToken = default)
    {
        var name = Tenant.NormalizeName(request.RestaurantName);
        var fullName = request.FullName?.Trim() ?? string.Empty;
        if (fullName.Length is < 2 or > 100) throw new ArgumentException("Adını və soyadını yaz (2–100 simvol).");
        var email = request.Email?.Trim() ?? string.Empty;
        if (email.Length > 200 || !MailAddress.TryCreate(email, out var address) || address.Address != email)
            throw new ArgumentException("Email ünvanı düzgün deyil.");

        // Rollar canlı serverdə də mövcud olsun (seed yalnız Development-də işləyir).
        foreach (var role in StaffRoles)
            if (!await roles.RoleExistsAsync(role))
                await roles.CreateAsync(new IdentityRole<Guid>(role));

        var requestedCode = string.IsNullOrWhiteSpace(request.RestaurantCode) ? null : Tenant.NormalizeCode(request.RestaurantCode);
        var code = requestedCode ?? await GenerateCodeAsync(name, cancellationToken);
        if (await dbContext.Tenants.AnyAsync(x => x.RestaurantCode == code, cancellationToken))
            throw new InvalidOperationException("Bu restoran kodu artıq istifadə olunur. Başqa kod seç.");

        await using var transaction = await dbContext.Database.BeginTransactionAsync(cancellationToken);
        try
        {
            var tenant = new Tenant(name, code, fullName, email);
            dbContext.Tenants.Add(tenant);
            await dbContext.SaveChangesAsync(cancellationToken);

            var admin = new ApplicationUser
            {
                UserName = $"{tenant.Id:N}_{Guid.NewGuid():N}",
                Email = email,
                EmailConfirmed = true,
                FullName = fullName,
                TenantId = tenant.Id,
                IsActive = true,
            };
            var created = await users.CreateAsync(admin, request.Password ?? string.Empty);
            if (!created.Succeeded)
                throw new ArgumentException("Şifrə ən azı 6 simvol olmalı, böyük və kiçik hərf, rəqəm və simvol (! - . @) saxlamalıdır.");
            if (!(await users.AddToRoleAsync(admin, AdminRole)).Succeeded)
                throw new ArgumentException("Hesab yaradılmadı. Yenidən cəhd et.");
            await transaction.CommitAsync(cancellationToken);
        }
        catch (DbUpdateException exception) when (exception.InnerException is PostgresException { SqlState: PostgresErrorCodes.UniqueViolation })
        {
            throw new InvalidOperationException("Bu restoran kodu elə indi tutuldu. Başqa kod seç.");
        }

        var session = await auth.LoginAsync(new LoginRequest(code, email, request.Password!))
            ?? throw new InvalidOperationException("Restoran yaradıldı. Kodun və şifrənlə daxil ol.");
        return new RegisterRestaurantResponse(code, session);
    }

    public async Task<RestaurantProfileDto?> GetAsync(Guid tenantId, CancellationToken cancellationToken = default) =>
        await dbContext.Tenants.AsNoTracking()
            .Where(x => x.Id == tenantId && x.IsActive)
            .Select(x => new RestaurantProfileDto(x.RestaurantName, x.RestaurantCode, x.ContactName, x.ContactEmail, x.CreatedAt))
            .SingleOrDefaultAsync(cancellationToken);

    public async Task<RestaurantProfileDto?> RenameAsync(Guid tenantId, string? name, CancellationToken cancellationToken = default)
    {
        var tenant = await dbContext.Tenants.SingleOrDefaultAsync(x => x.Id == tenantId && x.IsActive, cancellationToken);
        if (tenant is null) return null;

        tenant.Rename(name);
        await dbContext.SaveChangesAsync(cancellationToken);
        return await GetAsync(tenantId, cancellationToken);
    }

    public async Task CloseAsync(Guid tenantId, Guid adminId, string? password, CancellationToken cancellationToken = default)
    {
        var admin = await users.Users.SingleOrDefaultAsync(x => x.Id == adminId && x.TenantId == tenantId && x.IsActive, cancellationToken)
            ?? throw new InvalidOperationException("Hesab tapılmadı.");
        // Açıq qalmış kompüterdən kimsə təsadüfən və ya qəsdən bağlamasın.
        if (!(await signIn.CheckPasswordSignInAsync(admin, password ?? string.Empty, lockoutOnFailure: true)).Succeeded)
            throw new ArgumentException("Şifrə yanlışdır.");

        if (await dbContext.RestaurantOrders.AnyAsync(x => x.TenantId == tenantId && x.Status == OrderStatus.Open, cancellationToken))
            throw new InvalidOperationException("Açıq hesab var. Əvvəlcə bütün hesabları bağla.");
        if (await dbContext.Reservations.AnyAsync(
                x => x.TenantId == tenantId && (x.Status == ReservationStatus.Confirmed || x.Status == ReservationStatus.Seated), cancellationToken))
            throw new InvalidOperationException("Aktiv rezerv var. Əvvəlcə rezervləri ləğv et ki, müştərilərin pulu qaytarılsın.");

        var tenant = await dbContext.Tenants.SingleAsync(x => x.Id == tenantId, cancellationToken);
        tenant.Close();
        await dbContext.SaveChangesAsync(cancellationToken);

        var now = DateTimeOffset.UtcNow;
        await dbContext.RefreshTokens
            .Where(token => token.RevokedAt == null
                && dbContext.Users.Any(user => user.Id == token.UserId && user.TenantId == tenantId))
            .ExecuteUpdateAsync(setters => setters.SetProperty(token => token.RevokedAt, now), cancellationToken);
    }

    // "Şirin Çay evi" → SIRINCAYEVI; tutulubsa, sonuna təsadüfi rəqəmlər əlavə olunur.
    private async Task<string> GenerateCodeAsync(string name, CancellationToken cancellationToken)
    {
        var builder = new StringBuilder();
        foreach (var character in name.ToLowerInvariant())
        {
            var mapped = character switch
            {
                'ə' => 'e', 'ı' => 'i', 'ö' => 'o', 'ü' => 'u', 'ş' => 's', 'ç' => 'c', 'ğ' => 'g', _ => character,
            };
            if (char.IsAsciiLetterOrDigit(mapped)) builder.Append(char.ToUpperInvariant(mapped));
        }
        var prefix = builder.Length >= Tenant.CodeMinLength ? builder.ToString() : "MESA";
        if (prefix.Length > 14) prefix = prefix[..14];

        var code = prefix;
        while (await dbContext.Tenants.AnyAsync(x => x.RestaurantCode == code, cancellationToken))
            code = $"{prefix}{RandomNumberGenerator.GetInt32(1000, 10000)}";
        return code;
    }
}
