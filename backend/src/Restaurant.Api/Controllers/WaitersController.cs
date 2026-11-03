using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Restaurant.Infrastructure.Identity;
using Restaurant.Infrastructure.Persistence;
using System.Security.Claims;

namespace Restaurant.Api.Controllers;

[ApiController]
[Route("api/waiters")]
[Authorize(Roles = "Admin")]
public sealed class WaitersController : ControllerBase
{
    private readonly RestaurantDbContext _db;
    private readonly UserManager<ApplicationUser> _users;

    public WaitersController(RestaurantDbContext db, UserManager<ApplicationUser> users)
    {
        _db = db;
        _users = users;
    }

    [HttpPost]
    public Task<IActionResult> Create([FromBody] CreateWaiterRequest request) =>
        CreateStaffAsync(request, "Waiter");

    [HttpPost("~/api/kitchen-staff")]
    public Task<IActionResult> CreateKitchenStaff([FromBody] CreateWaiterRequest request) =>
        CreateStaffAsync(request, "Kitchen");

    private async Task<IActionResult> CreateStaffAsync(CreateWaiterRequest request, string role)
    {
        if (!Guid.TryParse(User.FindFirstValue("tenant_id"), out var tenantId)) return Forbid();
        if (!await _db.Tenants.AnyAsync(x => x.Id == tenantId && x.IsActive))
            return NotFound(new { message = "Restaurant was not found or is inactive." });
        if (string.IsNullOrWhiteSpace(request.FullName) || string.IsNullOrWhiteSpace(request.Email)
            || string.IsNullOrWhiteSpace(request.Password))
            return BadRequest(new { message = "Full name, email, and password are required." });

        var email = request.Email.Trim();
        if (await _users.Users.AnyAsync(x => x.TenantId == tenantId && x.NormalizedEmail == _users.NormalizeEmail(email)))
            return Conflict(new { message = "A user with this email already exists in this restaurant." });

        var user = new ApplicationUser
        {
            UserName = $"{tenantId:N}_{Guid.NewGuid():N}",
            Email = email,
            EmailConfirmed = true,
            FullName = request.FullName.Trim(),
            TenantId = tenantId,
            IsActive = true
        };
        var created = await _users.CreateAsync(user, request.Password);
        if (!created.Succeeded)
            return BadRequest(new { message = string.Join(" ", created.Errors.Select(x => x.Description)) });

        var assigned = await _users.AddToRoleAsync(user, role);
        if (!assigned.Succeeded)
        {
            await _users.DeleteAsync(user);
            return StatusCode(500, new { message = $"Could not assign the {role} role." });
        }

        return StatusCode(StatusCodes.Status201Created, new { user.Id, user.FullName, user.Email, role });
    }
}

public sealed record CreateWaiterRequest(string FullName, string Email, string Password);