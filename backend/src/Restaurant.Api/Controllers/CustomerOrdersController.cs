using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.SignalR;
using Restaurant.Api.Hubs;
using Restaurant.Application.Features.Orders.Commands;
using Restaurant.Application.Features.Tables.Queries;

namespace Restaurant.Api.Controllers;

// Müştərinin QR ilə sifarişi. Restoran və masa həmişə QR-dan tapılır — müştərinin göndərdiyi ID-yə etibar edilmir.
[ApiController]
[Route("api/customer/orders")]
[Authorize(Policy = "Customer")]
public sealed class CustomerOrdersController(
    ITableQueryService tableQueryService,
    IRestaurantOrderCommandService orderCommandService,
    IHubContext<OrdersHub> ordersHub) : ControllerBase
{
    private const int MaxLines = 30;
    private const int MaxQuantityPerLine = 20;

    [HttpPost]
    public async Task<IActionResult> Create(CustomerOrderRequest request, CancellationToken cancellationToken)
    {
        if (!TryGetCustomerId(out var customerId)) return Forbid();
        if (request.Items is null || request.Items.Count == 0 || request.Items.Count > MaxLines
            || request.Items.Any(item => item.Quantity is <= 0 or > MaxQuantityPerLine))
            return BadRequest(new { message = $"Sifarişdə 1–{MaxLines} yemək ola bilər, hər birindən ən çox {MaxQuantityPerLine} porsiya." });

        var table = await tableQueryService.FindByQrTokenAsync(request.QrToken, cancellationToken);
        if (table is null)
            return NotFound(new { message = "Bu QR kod heç bir aktiv masaya aid deyil." });

        try
        {
            var result = await orderCommandService.CreateForCustomerAsync(
                table.RestaurantId,
                customerId,
                new CreateRestaurantOrderRequest(table.TableId, null, request.Items),
                cancellationToken);

            await ordersHub.Clients.Group(OrdersHub.KitchenGroup(table.RestaurantId))
                .SendAsync("OrdersChanged", CancellationToken.None);
            await ordersHub.Clients.Group(OrdersHub.WaiterGroup(table.RestaurantId, result.WaiterId))
                .SendAsync("CustomerOrderPlaced", new
                {
                    tableNumber = result.TableNumber,
                    itemCount = request.Items.Sum(item => item.Quantity),
                    addedToExisting = result.AddedToExisting,
                }, CancellationToken.None);

            return Ok(new { orderId = result.OrderId, addedToExisting = result.AddedToExisting });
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

    // Müştərinin bu masada sifariş etdiyi yeməklər və vəziyyəti (bişirilir / hazırdır).
    [HttpGet("current")]
    public async Task<IActionResult> Current([FromQuery] string qrToken, CancellationToken cancellationToken)
    {
        if (!TryGetCustomerId(out var customerId)) return Forbid();

        var table = await tableQueryService.FindByQrTokenAsync(qrToken, cancellationToken);
        if (table is null)
            return NotFound(new { message = "Bu QR kod heç bir aktiv masaya aid deyil." });

        return Ok(await orderCommandService.GetCustomerItemsAsync(table.RestaurantId, table.TableId, customerId, cancellationToken));
    }

    private bool TryGetCustomerId(out Guid customerId) =>
        Guid.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier)
            ?? User.FindFirstValue(JwtRegisteredClaimNames.Sub), out customerId);
}

public sealed record CustomerOrderRequest(string QrToken, IReadOnlyList<CreateOrderItemRequest> Items);
