using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.SignalR;
using Restaurant.Api.Hubs;
using Restaurant.Application.Features.MenuCategories.Queries;
using Restaurant.Application.Features.MenuItems.Queries;
using Restaurant.Application.Features.Reservations;

namespace Restaurant.Api.Controllers;

// Müştərinin evdən masa rezerv etməsi. Restoranı müştəri seçir; masanın o restorana aid və boş olduğunu server yoxlayır.
[ApiController]
[Route("api/customer")]
[Authorize(Policy = "Customer")]
public sealed class CustomerReservationsController(
    IReservationService reservations,
    IMenuCategoryQueryService menuCategories,
    IMenuItemQueryService menuItems,
    IHubContext<OrdersHub> ordersHub) : ControllerBase
{
    [HttpGet("restaurants")]
    public async Task<IActionResult> GetRestaurants(CancellationToken cancellationToken) =>
        Ok(await reservations.GetRestaurantsAsync(cancellationToken));

    [HttpGet("restaurants/{restaurantId:guid}/menu")]
    public async Task<IActionResult> GetMenu(Guid restaurantId, CancellationToken cancellationToken)
    {
        // Yalnız rezerv qəbul edən restoranların menyusu evdən görünür.
        if ((await reservations.GetRestaurantsAsync(cancellationToken)).All(x => x.Id != restaurantId))
            return NotFound(new { message = "Bu restoran onlayn rezerv qəbul etmir." });

        var categories = (await menuCategories.GetAllAsync(restaurantId, cancellationToken))
            .Where(category => category.IsActive)
            .OrderBy(category => category.SortOrder)
            .ToArray();
        return Ok(new { categories, items = await menuItems.GetOrderableAsync(restaurantId, cancellationToken) });
    }

    [HttpGet("restaurants/{restaurantId:guid}/tables")]
    public Task<IActionResult> GetTables(
        Guid restaurantId, [FromQuery] DateTimeOffset startsAt, [FromQuery] int partySize, CancellationToken cancellationToken) =>
        RunAsync(async () => Ok(await reservations.GetAvailableTablesAsync(restaurantId, startsAt, partySize, cancellationToken)));

    [HttpGet("reservations")]
    public async Task<IActionResult> GetMine(CancellationToken cancellationToken) =>
        TryGetCustomerId(out var customerId)
            ? Ok(await reservations.GetForCustomerAsync(customerId, cancellationToken))
            : Forbid();

    [HttpPost("reservations")]
    public Task<IActionResult> Create(CreateReservationRequest request, CancellationToken cancellationToken) =>
        RunAsync(async () =>
        {
            if (!TryGetCustomerId(out var customerId)) return Forbid();
            var reservation = await reservations.CreateAsync(customerId, request, cancellationToken);
            await NotifyAsync(reservation.RestaurantId);
            return Ok(reservation);
        });

    [HttpPost("reservations/{reservationId:guid}/cancel")]
    public Task<IActionResult> Cancel(Guid reservationId, CancellationToken cancellationToken) =>
        RunAsync(async () =>
        {
            if (!TryGetCustomerId(out var customerId)) return Forbid();
            var reservation = await reservations.CancelByCustomerAsync(customerId, reservationId, cancellationToken);
            if (reservation is null) return NotFound(new { message = "Rezerv tapılmadı." });
            await NotifyAsync(reservation.RestaurantId);
            return Ok(reservation);
        });

    private Task NotifyAsync(Guid tenantId) =>
        ordersHub.Clients.Group(OrdersHub.KitchenGroup(tenantId)).SendAsync("OrdersChanged", CancellationToken.None);

    private async Task<IActionResult> RunAsync(Func<Task<IActionResult>> action)
    {
        try
        {
            return await action();
        }
        catch (ArgumentException exception)
        {
            return BadRequest(new
            {
                message = exception.ParamName is null
                    ? exception.Message
                    : exception.Message.Replace($" (Parameter '{exception.ParamName}')", string.Empty),
            });
        }
        catch (InvalidOperationException exception)
        {
            return Conflict(new { message = exception.Message });
        }
    }

    private bool TryGetCustomerId(out Guid customerId) =>
        Guid.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier)
            ?? User.FindFirstValue(JwtRegisteredClaimNames.Sub), out customerId);
}
