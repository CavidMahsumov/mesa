using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.SignalR;
using Restaurant.Api.Hubs;
using Restaurant.Application.Features.Orders.Commands;
using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using Restaurant.Domain.Enums;
using Microsoft.EntityFrameworkCore;
using Restaurant.Infrastructure.Persistence;

namespace Restaurant.Api.Controllers
{
    public sealed record CompleteOrderRequest(decimal CashAmount, decimal CardAmount);

    [ApiController]
    [Route("api/orders")]
    [Authorize]
    public class OrdersController : ControllerBase
    {
        private readonly IRestaurantOrderCommandService _orderCommandService;
        private readonly IHubContext<OrdersHub> _ordersHub;
        private readonly RestaurantDbContext _db;

        public OrdersController(
            IRestaurantOrderCommandService orderCommandService,
            IHubContext<OrdersHub> ordersHub,
            RestaurantDbContext db)
        {
            _orderCommandService = orderCommandService;
            _ordersHub = ordersHub;
            _db = db;
        }

        [HttpGet("open")]
        [Authorize(Roles = "Admin,Kitchen")]
        public async Task<IActionResult> GetOpen([FromQuery] string? station, CancellationToken cancellationToken)
        {
            if (!TryGetTenantId(out var tenantId)) return Forbid();

            OrderStationFilter? stationFilter;
            if (User.IsInRole("Admin"))
            {
                // Admin: ?station=kitchen | ?station={guid} | boş = hamısı.
                if (string.IsNullOrWhiteSpace(station))
                    stationFilter = null;
                else if (string.Equals(station, "kitchen", StringComparison.OrdinalIgnoreCase))
                    stationFilter = OrderStationFilter.MainKitchen;
                else if (Guid.TryParse(station, out var stationId))
                    stationFilter = new OrderStationFilter(stationId);
                else
                    return BadRequest(new { message = "station parametri 'kitchen' və ya məntəqə ID-si olmalıdır." });
            }
            else
            {
                // Mətbəx/bar işçisi yalnız öz məntəqəsinin sətirlərini görür.
                var callerStation = await GetCallerStationFilterAsync(tenantId, cancellationToken);
                if (callerStation is null) return Forbid();
                stationFilter = callerStation;
            }

            return Ok(await _orderCommandService.GetOpenAsync(tenantId, stationFilter, cancellationToken));
        }

        [HttpGet("my")]
        [Authorize(Roles = "Waiter")]
        public async Task<IActionResult> GetMine(CancellationToken cancellationToken)
        {
            if (!TryGetTenantId(out var tenantId) || !TryGetUserId(out var waiterId)) return Forbid();
            return Ok(await _orderCommandService.GetOpenForWaiterAsync(tenantId, waiterId, cancellationToken));
        }

        [HttpPost]
        [Authorize(Roles = "Waiter")]
        public async Task<IActionResult> Create([FromBody] CreateRestaurantOrderRequest orderRequest, CancellationToken cancellationToken)
        {
            var tenantIdValue = User.FindFirstValue("tenant_id");
            var waiterIdValue = User.FindFirstValue(ClaimTypes.NameIdentifier)
                ?? User.FindFirstValue(JwtRegisteredClaimNames.Sub);
            if (!Guid.TryParse(tenantIdValue, out var tenantId)
           || !Guid.TryParse(waiterIdValue, out var waiterId))
            {
                return Forbid();
            }

            try
            {
                var result = await _orderCommandService.CreateAsync(
                    tenantId,
                    waiterId,
                    orderRequest,
                    cancellationToken);

                await NotifyKitchenAsync(tenantId);

                return StatusCode(
                    result.AddedToExisting ? StatusCodes.Status200OK : StatusCodes.Status201Created,
                    new { id = result.OrderId, addedToExisting = result.AddedToExisting });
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

        [HttpPatch("items/{orderItemId:guid}/ready")]
        [Authorize(Roles = "Admin,Kitchen")]
        public async Task<IActionResult> MarkItemReady(Guid orderItemId, CancellationToken cancellationToken)
        {
            if (!TryGetTenantId(out var tenantId)) return Forbid();

            OrderStationFilter? requiredStation = null;
            if (!User.IsInRole("Admin"))
            {
                requiredStation = await GetCallerStationFilterAsync(tenantId, cancellationToken);
                if (requiredStation is null) return Forbid();
            }

            try
            {
                var notification = await _orderCommandService.MarkItemReadyAsync(tenantId, orderItemId, requiredStation, cancellationToken);
                if (notification is null)
                    return NotFound(new { message = "Open order item was not found." });

                await NotifyKitchenAsync(tenantId);
                await _ordersHub.Clients
                    .Group(OrdersHub.WaiterGroup(tenantId, notification.WaiterId))
                    .SendAsync("OrderItemReady", notification, CancellationToken.None);

                return NoContent();
            }
            catch (UnauthorizedAccessException exception)
            {
                return StatusCode(StatusCodes.Status403Forbidden, new { message = exception.Message });
            }
            catch (InvalidOperationException exception)
            {
                return Conflict(new { message = exception.Message });
            }
        }

        [HttpPost("items/{orderItemId:guid}/cancel")]
        [Authorize(Roles = "Admin")]
        public async Task<IActionResult> CancelItem(Guid orderItemId, CancellationToken cancellationToken)
        {
            if (!TryGetTenantId(out var tenantId)
                || !Guid.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier)
                    ?? User.FindFirstValue(JwtRegisteredClaimNames.Sub), out var adminId))
                return Forbid();
            try
            {
                if (!await _orderCommandService.CancelItemAsync(tenantId, orderItemId, adminId, cancellationToken))
                    return NotFound(new { message = "Open order item was not found." });

                await NotifyKitchenAsync(tenantId);
                return NoContent();
            }
            catch (InvalidOperationException exception)
            {
                return Conflict(new { message = exception.Message });
            }
        }

        [HttpPost("{orderId:guid}/complete")]
        [Authorize(Roles = "Admin")]
        public async Task<IActionResult> Complete(
            Guid orderId,
            [FromBody] CompleteOrderRequest request,
            CancellationToken cancellationToken)
        {
            if (!TryGetTenantId(out var tenantId)) return Forbid();
            try
            {
                if (!await _orderCommandService.CompleteAsync(
                        tenantId, orderId, null, request.CashAmount, request.CardAmount, cancellationToken))
                    return NotFound(new { message = "Open order was not found." });

                await NotifyKitchenAsync(tenantId);
                return NoContent();
            }
            catch (InvalidOperationException exception)
            {
                return Conflict(new { message = exception.Message });
            }
        }

        [HttpPost("items/{orderItemId:guid}/waste")]
        [Authorize(Roles = "Admin")]
        public async Task<IActionResult> WriteOffItem(
            Guid orderItemId, [FromBody] WriteOffItemRequest request, CancellationToken cancellationToken)
        {
            if (!TryGetTenantId(out var tenantId) || !TryGetUserId(out var adminId)) return Forbid();
            return await ChangeItemAsync(tenantId, () =>
                _orderCommandService.WriteOffItemAsync(tenantId, orderItemId, adminId, request.Reason ?? string.Empty, cancellationToken));
        }

        [HttpPatch("items/{orderItemId:guid}/served")]
        [Authorize(Roles = "Admin,Waiter")]
        public async Task<IActionResult> SetItemServed(
            Guid orderItemId, [FromBody] SetItemServedRequest request, CancellationToken cancellationToken)
        {
            if (!TryGetTenantId(out var tenantId) || !TryGetUserId(out var userId)) return Forbid();
            Guid? waiterId = User.IsInRole("Admin") ? null : userId;
            return await ChangeItemAsync(tenantId, () =>
                _orderCommandService.SetItemServedAsync(tenantId, orderItemId, waiterId, request.Served, cancellationToken));
        }

        // Səhv məntəqəyə düşən yemək: admin istənilən sətri, mətbəx/bar işçisi yalnız öz məntəqəsinin sətrini ötürür.
        [HttpPatch("items/{orderItemId:guid}/station")]
        [Authorize(Roles = "Admin,Kitchen")]
        public async Task<IActionResult> MoveItem(
            Guid orderItemId, [FromBody] MoveItemRequest request, CancellationToken cancellationToken)
        {
            if (!TryGetTenantId(out var tenantId)) return Forbid();

            OrderStationFilter? requiredStation = null;
            if (!User.IsInRole("Admin"))
            {
                requiredStation = await GetCallerStationFilterAsync(tenantId, cancellationToken);
                if (requiredStation is null) return Forbid();
            }

            return await ChangeItemAsync(tenantId, () =>
                _orderCommandService.MoveItemToStationAsync(tenantId, orderItemId, request.StationId, requiredStation, cancellationToken));
        }

        private async Task<IActionResult> ChangeItemAsync(Guid tenantId, Func<Task<bool>> change)
        {
            try
            {
                if (!await change()) return NotFound(new { message = "Açıq hesabda belə yemək tapılmadı." });
                await NotifyKitchenAsync(tenantId);
                return NoContent();
            }
            catch (UnauthorizedAccessException exception)
            {
                return StatusCode(StatusCodes.Status403Forbidden, new { message = exception.Message });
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

        [HttpPost("{orderId:guid}/cancel")]
        [Authorize(Roles = "Admin")]
        public async Task<IActionResult> Cancel(Guid orderId, CancellationToken cancellationToken)
        {
            if (!TryGetTenantId(out var tenantId) || !TryGetUserId(out var adminId)) return Forbid();
            try
            {
                if (!await _orderCommandService.CancelAsync(tenantId, orderId, adminId, cancellationToken))
                    return NotFound(new { message = "Open order was not found." });

                await NotifyKitchenAsync(tenantId);
                return NoContent();
            }
            catch (InvalidOperationException exception)
            {
                return Conflict(new { message = exception.Message });
            }
        }

        [HttpPatch("{orderId:guid}/service-charge")]
        [Authorize(Roles = "Admin,Waiter")]
        public async Task<IActionResult> SetServiceCharge(
            Guid orderId,
            [FromBody] SetServiceChargeRequest request,
            CancellationToken cancellationToken)
        {
            if (!TryGetTenantId(out var tenantId) || !TryGetUserId(out var userId)) return Forbid();

            // Ofisiant yalnız öz hesabını dəyişə bilər, admin istənilən hesabı.
            Guid? waiterId = User.IsInRole("Admin") ? null : userId;

            if (!await _orderCommandService.SetServiceChargeAsync(tenantId, orderId, waiterId, request.Applied, cancellationToken))
                return NotFound(new { message = "Open order was not found." });

            await NotifyKitchenAsync(tenantId);
            return NoContent();
        }

        [HttpPut("{orderId:guid}/discount")]
        [Authorize(Roles = "Admin")]
        public async Task<IActionResult> ApplyDiscount(
            Guid orderId,
            [FromBody] ApplyDiscountRequest request,
            CancellationToken cancellationToken)
        {
            if (!TryGetTenantId(out var tenantId) || !TryGetUserId(out var adminId)) return Forbid();
            if (!Enum.IsDefined(request.Type))
                return BadRequest(new { message = "Discount type must be Percent (1) or Amount (2)." });

            try
            {
                if (!await _orderCommandService.ApplyDiscountAsync(tenantId, orderId, adminId, request.Type, request.Value, cancellationToken))
                    return NotFound(new { message = "Open order was not found." });

                await NotifyKitchenAsync(tenantId);
                return NoContent();
            }
            catch (ArgumentException exception)
            {
                return BadRequest(new { message = exception.Message });
            }
        }

        [HttpDelete("{orderId:guid}/discount")]
        [Authorize(Roles = "Admin")]
        public async Task<IActionResult> RemoveDiscount(Guid orderId, CancellationToken cancellationToken)
        {
            if (!TryGetTenantId(out var tenantId)) return Forbid();

            if (!await _orderCommandService.RemoveDiscountAsync(tenantId, orderId, cancellationToken))
                return NotFound(new { message = "Open order was not found." });

            await NotifyKitchenAsync(tenantId);
            return NoContent();
        }

        [HttpGet("waiters")]
        [Authorize(Roles = "Admin,Waiter")]
        public async Task<IActionResult> GetWaiters(CancellationToken cancellationToken)
        {
            if (!TryGetTenantId(out var tenantId)) return Forbid();
            return Ok(await _orderCommandService.GetActiveWaitersAsync(tenantId, cancellationToken));
        }

        // Admin istənilən masanı, ofisiant yalnız öz masasını başqa ofisianta ötürür.
        [HttpPost("tables/{tableId:guid}/transfer")]
        [Authorize(Roles = "Admin,Waiter")]
        public async Task<IActionResult> TransferTable(
            Guid tableId,
            [FromBody] TransferTableRequest request,
            CancellationToken cancellationToken)
        {
            if (!TryGetTenantId(out var tenantId) || !TryGetUserId(out var userId)) return Forbid();
            Guid? currentWaiterId = User.IsInRole("Admin") ? null : userId;

            try
            {
                var notification = await _orderCommandService.TransferTableAsync(
                    tenantId, tableId, request.WaiterId, currentWaiterId, cancellationToken);
                if (notification is null)
                    return NotFound(new { message = "Bu masada açıq hesab yoxdur." });

                await NotifyKitchenAsync(tenantId);
                await _ordersHub.Clients
                    .Groups(
                        OrdersHub.WaiterGroup(tenantId, notification.FromWaiterId),
                        OrdersHub.WaiterGroup(tenantId, notification.ToWaiterId))
                    .SendAsync("TableTransferred", notification, CancellationToken.None);

                return Ok(notification);
            }
            catch (UnauthorizedAccessException exception)
            {
                return StatusCode(StatusCodes.Status403Forbidden, new { message = exception.Message });
            }
            catch (InvalidOperationException exception)
            {
                return Conflict(new { message = exception.Message });
            }
        }

        // Mətbəx ekranı bu siqnalı alanda açıq sifarişləri yenidən yükləyir.
        private Task NotifyKitchenAsync(Guid tenantId) =>
            _ordersHub.Clients
                .Group(OrdersHub.KitchenGroup(tenantId))
                .SendAsync("OrdersChanged", CancellationToken.None);

        // Məntəqə tokendən yox, DB-dən oxunur ki, admin dəyişəndə dərhal tətbiq olunsun.
        private async Task<OrderStationFilter?> GetCallerStationFilterAsync(Guid tenantId, CancellationToken cancellationToken)
        {
            if (!TryGetUserId(out var userId)) return null;
            var user = await _db.Users.AsNoTracking()
                .Where(x => x.Id == userId && x.TenantId == tenantId && x.IsActive)
                .Select(x => new { x.StationId })
                .SingleOrDefaultAsync(cancellationToken);
            return user is null ? null : new OrderStationFilter(user.StationId);
        }

        private bool TryGetTenantId(out Guid tenantId) =>
            Guid.TryParse(User.FindFirstValue("tenant_id"), out tenantId);

        private bool TryGetUserId(out Guid userId) =>
            Guid.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier)
                ?? User.FindFirstValue(JwtRegisteredClaimNames.Sub), out userId);

    }

    public sealed record SetServiceChargeRequest(bool Applied);

    public sealed record ApplyDiscountRequest(DiscountType Type, decimal Value);

    public sealed record TransferTableRequest(Guid WaiterId);

    public sealed record WriteOffItemRequest(string? Reason);

    public sealed record SetItemServedRequest(bool Served);

    // null = əsas mətbəx
    public sealed record MoveItemRequest(Guid? StationId);
}