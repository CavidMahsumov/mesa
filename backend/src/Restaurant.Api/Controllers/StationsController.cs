using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Restaurant.Domain.Entities;
using Restaurant.Infrastructure.Persistence;
using System.Security.Claims;

namespace Restaurant.Api.Controllers;

// Hazırlama məntəqələri (Bar, Qəlyan...). Əsas mətbəx burada sətir kimi yoxdur.
[ApiController]
[Route("api/stations")]
[Authorize]
public sealed class StationsController : ControllerBase
{
    private readonly RestaurantDbContext _db;
    public StationsController(RestaurantDbContext db) => _db = db;

    [HttpGet]
    public async Task<IActionResult> GetAll(CancellationToken ct)
    {
        if (!TryGetTenantId(out var tenantId)) return Forbid();
        var stations = await _db.Stations.AsNoTracking()
            .Where(x => x.TenantId == tenantId)
            .OrderBy(x => x.Name)
            .Select(x => new StationDto(x.Id, x.Name, x.Icon, x.IsActive))
            .ToListAsync(ct);
        return Ok(stations);
    }

    [HttpPost]
    [Authorize(Roles = "Admin")]
    public async Task<IActionResult> Create([FromBody] StationRequest request, CancellationToken ct)
    {
        if (!TryGetTenantId(out var tenantId)) return Forbid();

        Station station;
        try
        {
            station = new Station(tenantId, request.Name, request.Icon);
        }
        catch (ArgumentException exception)
        {
            return BadRequest(new { message = exception.Message });
        }

        if (await NameTakenAsync(tenantId, station.Name, null, ct))
            return Conflict(new { message = "Bu adda məntəqə artıq var." });

        _db.Stations.Add(station);
        await _db.SaveChangesAsync(ct);
        return StatusCode(StatusCodes.Status201Created, ToDto(station));
    }

    [HttpPut("{stationId:guid}")]
    [Authorize(Roles = "Admin")]
    public async Task<IActionResult> Update(Guid stationId, [FromBody] StationRequest request, CancellationToken ct)
    {
        if (!TryGetTenantId(out var tenantId)) return Forbid();
        var station = await _db.Stations.SingleOrDefaultAsync(x => x.Id == stationId && x.TenantId == tenantId, ct);
        if (station is null) return NotFound(new { message = "Məntəqə tapılmadı." });

        try
        {
            station.Update(request.Name, request.Icon);
        }
        catch (ArgumentException exception)
        {
            return BadRequest(new { message = exception.Message });
        }

        if (await NameTakenAsync(tenantId, station.Name, station.Id, ct))
            return Conflict(new { message = "Bu adda məntəqə artıq var." });

        await _db.SaveChangesAsync(ct);
        return Ok(ToDto(station));
    }

    [HttpPut("{stationId:guid}/active")]
    [Authorize(Roles = "Admin")]
    public async Task<IActionResult> SetActive(Guid stationId, [FromBody] SetStationActiveRequest request, CancellationToken ct)
    {
        if (!TryGetTenantId(out var tenantId)) return Forbid();
        var station = await _db.Stations.SingleOrDefaultAsync(x => x.Id == stationId && x.TenantId == tenantId, ct);
        if (station is null) return NotFound(new { message = "Məntəqə tapılmadı." });

        station.SetActive(request.IsActive);
        await _db.SaveChangesAsync(ct);
        return Ok(ToDto(station));
    }

    // Ad təkrarı böyük/kiçik hərfə baxmadan yoxlanır.
    private Task<bool> NameTakenAsync(Guid tenantId, string name, Guid? exceptId, CancellationToken ct)
    {
        var lowered = name.ToLowerInvariant();
        return _db.Stations.AnyAsync(x => x.TenantId == tenantId
            && x.Name.ToLower() == lowered
            && (!exceptId.HasValue || x.Id != exceptId.Value), ct);
    }

    private static StationDto ToDto(Station station) =>
        new(station.Id, station.Name, station.Icon, station.IsActive);

    private bool TryGetTenantId(out Guid tenantId) =>
        Guid.TryParse(User.FindFirstValue("tenant_id"), out tenantId);
}

public sealed record StationDto(Guid Id, string Name, string? Icon, bool IsActive);

public sealed record StationRequest(string Name, string? Icon);

public sealed record SetStationActiveRequest(bool IsActive);
