using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Restaurant.Application.Features.Games;
using Restaurant.Application.Features.Tables.Queries;

namespace Restaurant.Api.Controllers;

// Müştəri yemək gözləyərkən oynayır. Xalı server hesablayır, telefon yalnız toxunuşların vaxtını göndərir.
[ApiController]
[Route("api/customer/game")]
[Authorize(Policy = "Customer")]
public sealed class CustomerGamesController(IGameService games, ITableQueryService tables) : ControllerBase
{
    [HttpGet]
    public Task<IActionResult> GetStatus([FromQuery] string qrToken, CancellationToken cancellationToken) =>
        AtTableAsync(qrToken, async (restaurantId, tableId, customerId) =>
            Ok(await games.GetStatusAsync(restaurantId, tableId, customerId, cancellationToken)), cancellationToken);

    [HttpPost("start")]
    public Task<IActionResult> Start(GameStartRequest request, CancellationToken cancellationToken) =>
        AtTableAsync(request.QrToken, async (restaurantId, tableId, customerId) =>
            Ok(await games.StartAsync(restaurantId, tableId, customerId, cancellationToken)), cancellationToken);

    [HttpPost("{sessionId:guid}/finish")]
    public Task<IActionResult> Finish(Guid sessionId, GameFinishRequest request, CancellationToken cancellationToken) =>
        RunAsync(async customerId =>
        {
            var result = await games.FinishAsync(customerId, sessionId, request.Drops ?? [], cancellationToken);
            return result is null ? NotFound(new { message = "Oyun tapılmadı." }) : Ok(result);
        });

    private Task<IActionResult> AtTableAsync(
        string qrToken, Func<Guid, Guid, Guid, Task<IActionResult>> action, CancellationToken cancellationToken) =>
        RunAsync(async customerId =>
        {
            var table = await tables.FindByQrTokenAsync(qrToken, cancellationToken);
            return table is null
                ? NotFound(new { message = "Bu QR kod heç bir aktiv masaya aid deyil." })
                : await action(table.RestaurantId, table.TableId, customerId);
        });

    private async Task<IActionResult> RunAsync(Func<Guid, Task<IActionResult>> action)
    {
        if (!Guid.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier)
                ?? User.FindFirstValue(JwtRegisteredClaimNames.Sub), out var customerId)) return Forbid();
        try
        {
            return await action(customerId);
        }
        catch (ArgumentException exception)
        {
            return BadRequest(new { message = exception.Message });
        }
        catch (InvalidOperationException exception)
        {
            return Conflict(new { message = exception.Message });
        }
    }
}

public sealed record GameStartRequest(string QrToken);

public sealed record GameFinishRequest(IReadOnlyList<int>? Drops);
