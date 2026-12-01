using Microsoft.EntityFrameworkCore;
using Npgsql;
using Restaurant.Application.Features.Orders.Commands;
using Restaurant.Application.Features.Orders.Dtos;
using Restaurant.Application.Features.Payments;
using Restaurant.Domain.Entities;
using Restaurant.Domain.Enums;
using Restaurant.Infrastructure.Features.Stations;
using Restaurant.Infrastructure.Identity;
using Restaurant.Infrastructure.Persistence;
using System;
using System.Collections.Generic;
using System.Data;
using System.Linq;
using System.Text;
using System.Threading.Tasks;

namespace Restaurant.Infrastructure.Features.Orders
{
    public class RestaurantOrderCommandService : IRestaurantOrderCommandService
    {
        private readonly RestaurantDbContext _dbContext;
        private readonly IPaymentProvider _payments;

        public RestaurantOrderCommandService(RestaurantDbContext dbContext, IPaymentProvider payments)
        {
            _dbContext = dbContext;
            _payments = payments;
        }

        public Task<IReadOnlyList<RestaurantOrderDto>> GetOpenAsync(
            Guid tenantId,
            OrderStationFilter? stationFilter = null,
            CancellationToken cancellationToken = default) =>
            GetOpenOrdersAsync(tenantId, null, stationFilter, cancellationToken);

        public Task<IReadOnlyList<RestaurantOrderDto>> GetOpenForWaiterAsync(
            Guid tenantId,
            Guid waiterId,
            CancellationToken cancellationToken = default) =>
            GetOpenOrdersAsync(tenantId, waiterId, null, cancellationToken);

        private async Task<IReadOnlyList<RestaurantOrderDto>> GetOpenOrdersAsync(
            Guid tenantId,
            Guid? waiterId,
            OrderStationFilter? stationFilter,
            CancellationToken cancellationToken)
        {
            var orders = await _dbContext.RestaurantOrders
                .AsNoTracking()
                .Where(order => order.TenantId == tenantId && order.Status == OrderStatus.Open)
                .Where(order => !waiterId.HasValue || order.WaiterId == waiterId.Value)
                .OrderBy(order => order.CreatedAt)
                .Include(order => order.Items)
                .ToListAsync(cancellationToken);
            var tableIds = orders.Select(order => order.TableId).Distinct().ToArray();
            var waiterIds = orders.Select(order => order.WaiterId).Distinct().ToArray();
            var tableNumbers = await _dbContext.Tables.AsNoTracking()
                .Where(table => table.TenantId == tenantId && tableIds.Contains(table.Id))
                .ToDictionaryAsync(table => table.Id, table => table.Number, cancellationToken);
            var waiterNames = await _dbContext.Users.AsNoTracking()
                .Where(user => user.TenantId == tenantId && waiterIds.Contains(user.Id))
                .ToDictionaryAsync(user => user.Id, user => user.FullName, cancellationToken);
            var stations = await LoadStationsAsync(tenantId, cancellationToken);

            return orders.Select(order =>
            {
                var activeItems = order.Items
                    .Where(item => !item.CancelledAt.HasValue)
                    .Where(item => stationFilter is null || item.StationId == stationFilter.StationId)
                    .ToArray();
                // Məbləğlər həmişə bütün sifariş üzrədir, filtrdən asılı deyil.
                var totals = order.CalculateTotals();
                return new RestaurantOrderDto(
                    order.Id,
                    order.TableId,
                    tableNumbers[order.TableId],
                    order.WaiterId,
                    waiterNames[order.WaiterId],
                    order.Status,
                    order.CreatedAt,
                    totals.Subtotal,
                    order.ServiceChargeApplied,
                    order.ServiceChargePercent,
                    totals.ServiceCharge,
                    order.DiscountType,
                    order.DiscountValue,
                    totals.Discount,
                    totals.Total,
                    activeItems.Select(item =>
                    {
                        var (stationName, stationIcon) = DescribeStation(stations, item.StationId);
                        return new OrderLineDto(item.Id, item.MenuItemName, item.UnitPrice,
                            item.Quantity, item.KitchenStatus, item.Notes, item.SentToKitchenAt,
                            item.StationId, stationName, stationIcon, item.OrderedByCustomerId.HasValue, item.RedeemedPoints,
                            item.ServedAt);
                    }).ToArray(),
                    order.PrepaidAmount);
            })
            // Filtr varsa, bu məntəqəyə aid sətri olmayan sifarişlər göstərilmir.
            .Where(dto => stationFilter is null || dto.Items.Count > 0)
            .ToArray();
        }

        private Task<Dictionary<Guid, Station>> LoadStationsAsync(
            Guid tenantId,
            CancellationToken cancellationToken) =>
            _dbContext.Stations.AsNoTracking()
                .Where(station => station.TenantId == tenantId)
                .ToDictionaryAsync(station => station.Id, cancellationToken);

        private static (string Name, string? Icon) DescribeStation(
            IReadOnlyDictionary<Guid, Station> stations,
            Guid? stationId) =>
            stationId.HasValue && stations.TryGetValue(stationId.Value, out var station)
                ? (station.Name, station.Icon)
                : (StationGuard.MainKitchenName, StationGuard.MainKitchenIcon);

        public async Task<OrderItemReadyNotification?> MarkItemReadyAsync(
            Guid tenantId,
            Guid orderItemId,
            OrderStationFilter? requiredStation = null,
            CancellationToken cancellationToken = default)
        {
            var row = await _dbContext.OrderItems
                .Where(x => x.Id == orderItemId && x.TenantId == tenantId)
                .Join(_dbContext.RestaurantOrders.Where(order =>
                        order.TenantId == tenantId && order.Status == OrderStatus.Open),
                    item => item.RestaurantOrderId, order => order.Id,
                    (item, order) => new { Item = item, order.WaiterId, order.TableId })
                .SingleOrDefaultAsync(cancellationToken);
            if (row is null) return null;
            if (requiredStation is not null && row.Item.StationId != requiredStation.StationId)
                throw new UnauthorizedAccessException("Bu sətir başqa məntəqəyə aiddir.");
            row.Item.MarkReady();
            await _dbContext.SaveChangesAsync(cancellationToken);

            var tableNumber = await _dbContext.Tables
                .Where(table => table.Id == row.TableId && table.TenantId == tenantId)
                .Select(table => table.Number)
                .SingleAsync(cancellationToken);

            var stationName = StationGuard.MainKitchenName;
            string? stationIcon = StationGuard.MainKitchenIcon;
            if (row.Item.StationId.HasValue)
            {
                var station = await _dbContext.Stations.AsNoTracking()
                    .SingleOrDefaultAsync(x => x.Id == row.Item.StationId.Value && x.TenantId == tenantId, cancellationToken);
                if (station is not null)
                    (stationName, stationIcon) = (station.Name, station.Icon);
            }

            return new OrderItemReadyNotification(
                row.Item.RestaurantOrderId,
                row.Item.Id,
                row.WaiterId,
                tableNumber,
                row.Item.MenuItemName,
                row.Item.Quantity,
                stationName,
                stationIcon);
        }
        public async Task<bool> CancelItemAsync(
            Guid tenantId,
            Guid orderItemId,
            Guid cancelledByUserId,
            CancellationToken cancellationToken = default)
        {
            await using var transaction = await _dbContext.Database.BeginTransactionAsync(
                IsolationLevel.Serializable, cancellationToken);
            try
            {
                var order = await _dbContext.RestaurantOrders
                    .Include(x => x.Items)
                    .SingleOrDefaultAsync(x => x.TenantId == tenantId
                        && x.Status == OrderStatus.Open
                        && x.Items.Any(item => item.Id == orderItemId), cancellationToken);
                if (order is null) return false;

                order.CancelItem(orderItemId);
                RefundRedeemedPoints(order, [orderItemId]);

                await ReturnConsumedStockAsync(tenantId, [orderItemId], cancelledByUserId, cancellationToken);

                await _dbContext.SaveChangesAsync(cancellationToken);
                await transaction.CommitAsync(cancellationToken);
                return true;
            }
            catch
            {
                await transaction.DisposeAsync();
                throw;
            }
        }

        public async Task<bool> WriteOffItemAsync(
            Guid tenantId,
            Guid orderItemId,
            Guid adminId,
            string reason,
            CancellationToken cancellationToken = default)
        {
            await using var transaction = await _dbContext.Database.BeginTransactionAsync(
                IsolationLevel.Serializable, cancellationToken);
            try
            {
                var order = await _dbContext.RestaurantOrders
                    .Include(x => x.Items)
                    .SingleOrDefaultAsync(x => x.TenantId == tenantId
                        && x.Status == OrderStatus.Open
                        && x.Items.Any(item => item.Id == orderItemId), cancellationToken);
                if (order is null) return false;

                order.WriteOffItem(orderItemId, reason);
                RefundRedeemedPoints(order, [orderItemId]);

                // Ərzaq sərfdən itkiyə keçir: qalıq dəyişmir, amma anbar tarixçəsində itki kimi görünür.
                await ReturnConsumedStockAsync(tenantId, [orderItemId], adminId, cancellationToken, reason.Trim());

                await _dbContext.SaveChangesAsync(cancellationToken);
                await transaction.CommitAsync(cancellationToken);
                return true;
            }
            catch
            {
                await transaction.DisposeAsync();
                throw;
            }
        }

        public async Task<bool> SetItemServedAsync(
            Guid tenantId,
            Guid orderItemId,
            Guid? waiterId,
            bool served,
            CancellationToken cancellationToken = default)
        {
            var item = await FindOpenItemAsync(tenantId, orderItemId, waiterId, cancellationToken);
            if (item is null) return false;

            item.SetServed(served);
            await _dbContext.SaveChangesAsync(cancellationToken);
            return true;
        }

        public async Task<bool> MoveItemToStationAsync(
            Guid tenantId,
            Guid orderItemId,
            Guid? stationId,
            OrderStationFilter? requiredStation,
            CancellationToken cancellationToken = default)
        {
            var item = await FindOpenItemAsync(tenantId, orderItemId, null, cancellationToken);
            if (item is null) return false;
            if (requiredStation is not null && item.StationId != requiredStation.StationId)
                throw new UnauthorizedAccessException("Bu sətir başqa məntəqəyə aiddir.");
            if (stationId.HasValue && !await _dbContext.Stations.AnyAsync(
                    station => station.Id == stationId.Value && station.TenantId == tenantId && station.IsActive, cancellationToken))
                throw new InvalidOperationException("Seçilən məntəqə tapılmadı və ya aktiv deyil.");

            item.MoveToStation(stationId);
            await _dbContext.SaveChangesAsync(cancellationToken);
            return true;
        }

        private Task<OrderItem?> FindOpenItemAsync(
            Guid tenantId, Guid orderItemId, Guid? waiterId, CancellationToken cancellationToken) =>
            _dbContext.OrderItems.SingleOrDefaultAsync(item => item.Id == orderItemId
                && item.TenantId == tenantId
                && _dbContext.RestaurantOrders.Any(order => order.Id == item.RestaurantOrderId
                    && order.TenantId == tenantId
                    && order.Status == OrderStatus.Open
                    && (waiterId == null || order.WaiterId == waiterId)), cancellationToken);

        public async Task<bool> CompleteAsync(
            Guid tenantId,
            Guid orderId,
            Guid? waiterId,
            decimal cashAmount,
            decimal cardAmount,
            CancellationToken cancellationToken = default)
        {
            var order = await _dbContext.RestaurantOrders
                .Include(x => x.Items)
                .SingleOrDefaultAsync(x => x.Id == orderId
                    && x.TenantId == tenantId
                    && x.Status == OrderStatus.Open
                    && (!waiterId.HasValue || x.WaiterId == waiterId.Value), cancellationToken);
            if (order is null) return false;

            order.Complete(cashAmount, cardAmount);
            // Hesabın bağlanması və bal eyni SaveChanges ilə yazılır: biri alınmasa, heç biri yazılmır.
            await AwardPointsAsync(order, cancellationToken);

            var reservation = order.ReservationId.HasValue
                ? await _dbContext.Reservations.SingleOrDefaultAsync(
                    x => x.Id == order.ReservationId.Value && x.TenantId == tenantId, cancellationToken)
                : null;
            if (reservation is { IsActive: true })
                reservation.CompleteWithBill(order.CompletedAt!.Value, order.PrepaidAmount);

            await _dbContext.SaveChangesAsync(cancellationToken);

            // Hesab qabaqcadan ödəniləndən az olubsa, qalan məbləğ müştəriyə qaytarılır.
            if (reservation is { RefundedAmount: > 0, PaymentStatus: ReservationPaymentStatus.Applied })
                await _payments.RefundAsync(reservation.PaymentReference, reservation.RefundedAmount, cancellationToken);
            return true;
        }

        // Hesab bağlananda: bu hesabda QR ilə yemək sifariş etmiş hər qeydiyyatlı müştəriyə bir dəfə bal yazılır.
        // Qonaq bal almır; hesab bağlanmazdan əvvəl qeydiyyatdan keçibsə, artıq qonaq sayılmır və bal alır.
        private async Task AwardPointsAsync(RestaurantOrder order, CancellationToken cancellationToken)
        {
            var settings = await _dbContext.Tenants.AsNoTracking()
                .Where(tenant => tenant.Id == order.TenantId)
                .Select(tenant => new { tenant.PointsEnabled, tenant.PointsPerOrder })
                .SingleAsync(cancellationToken);
            if (!settings.PointsEnabled || settings.PointsPerOrder <= 0) return;

            // Yalnız pulla alınan yemək bal qazandırır: təkcə hədiyyə alan müştəri həmin hesabdan yenidən bal toplamır.
            var customerIds = order.Items
                .Where(item => item.OrderedByCustomerId.HasValue && !item.CancelledAt.HasValue && item.RedeemedPoints == 0)
                .Select(item => item.OrderedByCustomerId!.Value)
                .Distinct()
                .ToArray();
            if (customerIds.Length == 0) return;

            var registeredIds = await _dbContext.Customers
                .Where(customer => customerIds.Contains(customer.Id) && customer.PasswordHash != null)
                .Select(customer => customer.Id)
                .ToListAsync(cancellationToken);
            var alreadyAwarded = await _dbContext.CustomerPointTransactions
                .Where(transaction => transaction.RestaurantOrderId == order.Id && transaction.Type == PointTransactionType.Earned)
                .Select(transaction => transaction.CustomerId)
                .ToListAsync(cancellationToken);

            foreach (var customerId in registeredIds.Except(alreadyAwarded))
                _dbContext.CustomerPointTransactions.Add(
                    CustomerPointTransaction.Earned(customerId, order.TenantId, order.Id, settings.PointsPerOrder));
        }

        // Ləğv olunan hədiyyə yeməyin balı müştəriyə qayıdır.
        private void RefundRedeemedPoints(RestaurantOrder order, IReadOnlyCollection<Guid> cancelledItemIds)
        {
            foreach (var item in order.Items.Where(item => cancelledItemIds.Contains(item.Id)
                         && item.RedeemedPoints > 0 && item.OrderedByCustomerId.HasValue))
                _dbContext.CustomerPointTransactions.Add(CustomerPointTransaction.Refunded(
                    item.OrderedByCustomerId!.Value, order.TenantId, order.Id, item.Id, item.RedeemedPoints));
        }

        // Balans kifayət etməsə və ya yemək hədiyyə deyilsə, sifariş bütövlükdə qəbul olunmur.
        // Serializable tranzaksiyanın içində çağırılır — eyni bal iki telefondan xərclənə bilməz.
        private async Task EnsureCanRedeemAsync(
            Tenant tenant,
            Guid? customerId,
            IReadOnlyList<CreateOrderItemRequest> items,
            IReadOnlyDictionary<Guid, MenuItem> menuItemsById,
            CancellationToken cancellationToken)
        {
            var redeemed = items.Where(item => item.Redeem).ToArray();
            if (redeemed.Length == 0) return;

            if (!customerId.HasValue)
                throw new InvalidOperationException("Hədiyyəni yalnız müştəri öz balı ilə ala bilər.");
            if (!tenant.PointsEnabled)
                throw new InvalidOperationException("Bu restoranda bal sistemi söndürülüb.");
            if (!await _dbContext.Customers.AnyAsync(
                    customer => customer.Id == customerId.Value && customer.PasswordHash != null, cancellationToken))
                throw new InvalidOperationException("Hədiyyə almaq üçün qeydiyyatdan keç.");

            var cost = 0;
            foreach (var item in redeemed)
            {
                var menuItem = menuItemsById[item.MenuItemId];
                if (menuItem.RewardPoints is null)
                    throw new InvalidOperationException($"{menuItem.Name} balla alınmır.");
                cost = checked(cost + menuItem.RewardPoints.Value * item.Quantity);
            }

            var balance = await _dbContext.CustomerPointTransactions
                .Where(transaction => transaction.CustomerId == customerId.Value && transaction.TenantId == tenant.Id)
                .SumAsync(transaction => transaction.Points, cancellationToken);
            if (balance < cost)
                throw new InvalidOperationException($"Balın kifayət etmir: lazımdır {cost}, balın {balance}.");
        }

        public async Task<bool> CancelAsync(
            Guid tenantId,
            Guid orderId,
            Guid cancelledByUserId,
            CancellationToken cancellationToken = default)
        {
            await using var transaction = await _dbContext.Database.BeginTransactionAsync(
                IsolationLevel.Serializable, cancellationToken);
            try
            {
                var order = await _dbContext.RestaurantOrders
                    .Include(x => x.Items)
                    .SingleOrDefaultAsync(x => x.Id == orderId
                        && x.TenantId == tenantId
                        && x.Status == OrderStatus.Open, cancellationToken);
                if (order is null) return false;

                var itemIdsToCancel = order.Items
                    .Where(item => !item.CancelledAt.HasValue && item.KitchenStatus != KitchenStatus.Ready)
                    .Select(item => item.Id)
                    .ToArray();
                foreach (var itemId in itemIdsToCancel)
                    order.CancelItem(itemId);
                order.Cancel();
                RefundRedeemedPoints(order, itemIdsToCancel);

                // Rezerv qalır: müştəri yenidən sifariş versə, ödədiyi məbləğ yeni hesaba keçir.
                var reservation = await _dbContext.Reservations
                    .SingleOrDefaultAsync(x => x.TenantId == tenantId && x.RestaurantOrderId == order.Id, cancellationToken);
                reservation?.DetachOrder();

                await ReturnConsumedStockAsync(tenantId, itemIdsToCancel, cancelledByUserId, cancellationToken);

                await _dbContext.SaveChangesAsync(cancellationToken);
                await transaction.CommitAsync(cancellationToken);
                return true;
            }
            catch
            {
                await transaction.DisposeAsync();
                throw;
            }
        }

        public async Task<bool> SetServiceChargeAsync(
            Guid tenantId,
            Guid orderId,
            Guid? waiterId,
            bool applied,
            CancellationToken cancellationToken = default)
        {
            var order = await FindOpenOrderAsync(tenantId, orderId, waiterId, cancellationToken);
            if (order is null) return false;

            var percent = await _dbContext.Tenants
                .Where(x => x.Id == tenantId)
                .Select(x => x.ServiceChargePercent)
                .SingleAsync(cancellationToken);

            order.SetServiceCharge(applied, percent);
            await _dbContext.SaveChangesAsync(cancellationToken);
            return true;
        }

        public async Task<bool> ApplyDiscountAsync(
            Guid tenantId,
            Guid orderId,
            Guid adminId,
            DiscountType type,
            decimal value,
            CancellationToken cancellationToken = default)
        {
            var order = await FindOpenOrderAsync(tenantId, orderId, null, cancellationToken);
            if (order is null) return false;

            order.ApplyDiscount(type, value, adminId);
            await _dbContext.SaveChangesAsync(cancellationToken);
            return true;
        }

        public async Task<bool> RemoveDiscountAsync(
            Guid tenantId,
            Guid orderId,
            CancellationToken cancellationToken = default)
        {
            var order = await FindOpenOrderAsync(tenantId, orderId, null, cancellationToken);
            if (order is null) return false;

            order.RemoveDiscount();
            await _dbContext.SaveChangesAsync(cancellationToken);
            return true;
        }

        public async Task<IReadOnlyList<WaiterOptionDto>> GetActiveWaitersAsync(
            Guid tenantId,
            CancellationToken cancellationToken = default) =>
            await ActiveWaitersQuery(tenantId)
                .OrderBy(user => user.FullName)
                .Select(user => new WaiterOptionDto(user.Id, user.FullName))
                .ToListAsync(cancellationToken);

        public async Task<TableTransferredNotification?> TransferTableAsync(
            Guid tenantId,
            Guid tableId,
            Guid toWaiterId,
            Guid? currentWaiterId,
            CancellationToken cancellationToken = default)
        {
            await using var transaction = await _dbContext.Database.BeginTransactionAsync(
                IsolationLevel.Serializable, cancellationToken);
            try
            {
                var orders = await _dbContext.RestaurantOrders
                    .Where(x => x.TenantId == tenantId && x.TableId == tableId && x.Status == OrderStatus.Open)
                    .OrderBy(x => x.CreatedAt)
                    .ToListAsync(cancellationToken);
                if (orders.Count == 0) return null;

                // Masanın sahibi — ən köhnə açıq hesabın ofisiantı (TableQueryService ilə eyni qayda).
                var fromWaiterId = orders[0].WaiterId;
                if (currentWaiterId.HasValue && currentWaiterId.Value != fromWaiterId)
                    throw new UnauthorizedAccessException("Yalnız öz masanı ötürə bilərsən.");
                if (toWaiterId == fromWaiterId)
                    throw new InvalidOperationException("Masa artıq bu ofisiantdadır.");

                var toWaiterName = await ActiveWaitersQuery(tenantId)
                    .Where(user => user.Id == toWaiterId)
                    .Select(user => user.FullName)
                    .SingleOrDefaultAsync(cancellationToken)
                    ?? throw new InvalidOperationException("Seçilən ofisiant tapılmadı və ya aktiv deyil.");
                var fromWaiterName = await _dbContext.Users
                    .Where(user => user.Id == fromWaiterId && user.TenantId == tenantId)
                    .Select(user => user.FullName)
                    .SingleOrDefaultAsync(cancellationToken) ?? "Ofisiant";
                var tableNumber = await _dbContext.Tables
                    .Where(table => table.Id == tableId && table.TenantId == tenantId)
                    .Select(table => table.Number)
                    .SingleAsync(cancellationToken);

                foreach (var order in orders)
                    order.TransferTo(toWaiterId);

                await _dbContext.SaveChangesAsync(cancellationToken);
                await transaction.CommitAsync(cancellationToken);

                return new TableTransferredNotification(
                    tableId, tableNumber, fromWaiterId, fromWaiterName, toWaiterId, toWaiterName);
            }
            catch
            {
                await transaction.DisposeAsync();
                throw;
            }
        }

        private IQueryable<ApplicationUser> ActiveWaitersQuery(Guid tenantId) =>
            from user in _dbContext.Users
            join userRole in _dbContext.UserRoles on user.Id equals userRole.UserId
            join role in _dbContext.Roles on userRole.RoleId equals role.Id
            where user.TenantId == tenantId && user.IsActive && user.IsOnShift && role.Name == "Waiter"
            select user;

        private Task<RestaurantOrder?> FindOpenOrderAsync(
            Guid tenantId,
            Guid orderId,
            Guid? waiterId,
            CancellationToken cancellationToken) =>
            _dbContext.RestaurantOrders
                .SingleOrDefaultAsync(x => x.Id == orderId
                    && x.TenantId == tenantId
                    && x.Status == OrderStatus.Open
                    && (!waiterId.HasValue || x.WaiterId == waiterId.Value), cancellationToken);

        private async Task ReturnConsumedStockAsync(
            Guid tenantId,
            IReadOnlyCollection<Guid> orderItemIds,
            Guid returnedByUserId,
            CancellationToken cancellationToken,
            // Verilibsə, qaytarılan ərzaq dərhal itki kimi silinir.
            string? wasteReason = null)
        {
            if (orderItemIds.Count == 0) return;

            var consumptions = await _dbContext.StockMovements
                .Where(x => x.TenantId == tenantId
                    && x.OrderItemId.HasValue
                    && orderItemIds.Contains(x.OrderItemId.Value)
                    && x.Type == StockMovementType.Consumed)
                .ToListAsync(cancellationToken);
            if (consumptions.Count == 0) return;

            var ingredientIds = consumptions.Select(x => x.IngredientId).Distinct().ToArray();
            var ingredientsById = await _dbContext.Ingredients
                .Where(x => x.TenantId == tenantId && ingredientIds.Contains(x.Id))
                .ToDictionaryAsync(x => x.Id, cancellationToken);

            foreach (var consumption in consumptions)
            {
                _dbContext.StockMovements.Add(ingredientsById[consumption.IngredientId].ApplyMovement(
                    Math.Abs(consumption.QuantityChange),
                    StockMovementType.Returned,
                    returnedByUserId,
                    $"Returned after cancelling order item {consumption.OrderItemId}",
                    consumption.OrderItemId));
                if (wasteReason is null) continue;

                _dbContext.StockMovements.Add(ingredientsById[consumption.IngredientId].ApplyMovement(
                    -Math.Abs(consumption.QuantityChange),
                    StockMovementType.Waste,
                    returnedByUserId,
                    wasteReason,
                    consumption.OrderItemId));
            }
        }

        public Task<CreateRestaurantOrderResult> CreateAsync(
            Guid tenantId,
            Guid waiterId,
            CreateRestaurantOrderRequest request,
            CancellationToken cancellationToken = default) =>
            CreateWithRetryAsync(tenantId, waiterId, null, request, null, cancellationToken);

        public Task<CreateRestaurantOrderResult> CreateForCustomerAsync(
            Guid tenantId,
            Guid customerId,
            CreateRestaurantOrderRequest request,
            CancellationToken cancellationToken = default) =>
            CreateWithRetryAsync(tenantId, null, customerId, request, null, cancellationToken);

        public Task<CreateRestaurantOrderResult> CreateForReservationAsync(
            Reservation reservation,
            CancellationToken cancellationToken = default) =>
            CreateWithRetryAsync(
                reservation.TenantId,
                null,
                reservation.CustomerId,
                new CreateRestaurantOrderRequest(
                    reservation.TableId,
                    null,
                    reservation.Items.Select(item => new CreateOrderItemRequest(item.MenuItemId, item.Quantity, item.Notes)).ToArray()),
                reservation,
                cancellationToken);

        public async Task<IReadOnlyList<CustomerOrderLineDto>> GetCustomerItemsAsync(
            Guid tenantId,
            Guid tableId,
            Guid customerId,
            CancellationToken cancellationToken = default) =>
            await (
                from item in _dbContext.OrderItems.AsNoTracking()
                join order in _dbContext.RestaurantOrders.AsNoTracking() on item.RestaurantOrderId equals order.Id
                where order.TenantId == tenantId
                    && order.TableId == tableId
                    && order.Status == OrderStatus.Open
                    && item.OrderedByCustomerId == customerId
                    && item.CancelledAt == null
                orderby item.SentToKitchenAt
                select new CustomerOrderLineDto(item.Id, item.MenuItemName, item.Quantity, item.UnitPrice,
                    item.KitchenStatus, item.Notes, item.SentToKitchenAt, item.RedeemedPoints))
                .ToListAsync(cancellationToken);

        // İki masa eyni anda sifariş verəndə Postgres birini 40001 ilə dayandırır — istifadəçiyə xəta göstərmək əvəzinə təkrar olunur.
        private async Task<CreateRestaurantOrderResult> CreateWithRetryAsync(
            Guid tenantId,
            Guid? requestedWaiterId,
            Guid? customerId,
            CreateRestaurantOrderRequest request,
            Reservation? dueReservation,
            CancellationToken cancellationToken)
        {
            const int maxAttempts = 4;
            for (var attempt = 1; ; attempt++)
            {
                try
                {
                    return await CreateCoreAsync(
                        tenantId, requestedWaiterId, customerId, request, dueReservation, cancellationToken);
                }
                catch (Exception exception) when (IsSerializationConflict(exception))
                {
                    if (attempt == maxAttempts)
                        throw new InvalidOperationException("Sistem bu an məşğuldur. Sifarişi bir də göndər.");
                    _dbContext.ChangeTracker.Clear();
                    await Task.Delay(Random.Shared.Next(20, 60) * attempt, cancellationToken);
                }
            }
        }

        private static bool IsSerializationConflict(Exception? exception)
        {
            for (; exception is not null; exception = exception.InnerException)
                if (exception is PostgresException { SqlState: PostgresErrorCodes.SerializationFailure or PostgresErrorCodes.DeadlockDetected
                    // Masada eyni anda iki açıq hesab yaranmır (unikal indeks) — təkrarda mövcud hesaba əlavə olunur.
                    or PostgresErrorCodes.UniqueViolation })
                    return true;
            return false;
        }

        // Ofisiant (requestedWaiterId) və ya müştəri (customerId) sifarişi — qalan qaydalar eynidir.
        private async Task<CreateRestaurantOrderResult> CreateCoreAsync(
            Guid tenantId,
            Guid? requestedWaiterId,
            Guid? customerId,
            CreateRestaurantOrderRequest request,
            Reservation? dueReservation,
            CancellationToken cancellationToken)
        {
            ArgumentNullException.ThrowIfNull(request);
            if (tenantId == Guid.Empty)
                throw new ArgumentException("Tenant ID cannot be empty.", nameof(tenantId));

            if (requestedWaiterId is null && customerId is null)
                throw new ArgumentException("Sifarişi ofisiant və ya müştəri verməlidir.");

            if (requestedWaiterId == Guid.Empty)
                throw new ArgumentException("Waiter ID cannot be empty.", nameof(requestedWaiterId));

            if (requestedWaiterId.HasValue)
            {
                var waiter = await _dbContext.Users
                    .Where(user => user.Id == requestedWaiterId.Value && user.TenantId == tenantId && user.IsActive)
                    .Select(user => new { user.IsOnShift })
                    .SingleOrDefaultAsync(cancellationToken)
                    ?? throw new InvalidOperationException("Waiter was not found or is inactive.");
                if (!waiter.IsOnShift)
                    throw new InvalidOperationException("Növbədə deyilsən. Masalar ekranında növbəni aç.");
            }

            if (request.TableId == Guid.Empty)
                throw new ArgumentException("Table ID cannot be empty.", nameof(request));

            if (request.Items is null || request.Items.Count == 0)
                throw new ArgumentException("An order must contain at least one item.", nameof(request));

            if (request.Items.Any(item =>
                    item.MenuItemId == Guid.Empty || item.Quantity <= 0))
            {
                throw new ArgumentException(
                    "Each order item must have a valid menu item and a positive quantity.",
                    nameof(request));
            }

            await using var transaction =
                await _dbContext.Database.BeginTransactionAsync(
                    IsolationLevel.Serializable,
                    cancellationToken);

            try
            {
                var tenant = await _dbContext.Tenants
                    .SingleOrDefaultAsync(
                        x => x.Id == tenantId && x.IsActive,
                        cancellationToken)
                    ?? throw new InvalidOperationException("Restaurant was not found or is inactive.");

                var table = await _dbContext.Tables
                    .SingleOrDefaultAsync(
                        x => x.Id == request.TableId
                             && x.TenantId == tenantId
                             && x.IsActive,
                        cancellationToken)
                    ?? throw new InvalidOperationException(
                        "Table was not found or is inactive.");

                var menuItemIds = request.Items
                    .Select(x => x.MenuItemId)
                    .Distinct()
                    .ToArray();

                var existingOrder = await _dbContext.RestaurantOrders
                    .Include(x => x.Items)
                    .Where(x => x.TenantId == tenantId
                        && x.TableId == table.Id
                        && x.Status == OrderStatus.Open)
                    .OrderBy(x => x.CreatedAt)
                    .FirstOrDefaultAsync(cancellationToken);

                // Rezervin yeməkləri başqa müştərinin hesabına qarışmasın — masa boşalana qədər gözləyir.
                if (dueReservation is not null && existingOrder is not null && existingOrder.ReservationId != dueReservation.Id)
                    throw new InvalidOperationException("Masada hələ başqa açıq hesab var — rezervin yeməkləri mətbəxə göndərilmədi.");

                Guid waiterId;
                if (customerId.HasValue)
                {
                    // Müştəri sifarişi: masanın ofisiantı varsa onda qalır, yoxdursa ən az masası olan aktiv ofisianta verilir.
                    waiterId = existingOrder?.WaiterId
                        ?? await PickLeastBusyWaiterAsync(tenantId, cancellationToken)
                        ?? throw new InvalidOperationException("Hazırda xidmət edən ofisiant yoxdur. Zəhmət olmasa ofisianta yaxınlaşın.");
                }
                else
                {
                    waiterId = requestedWaiterId!.Value;
                    if (existingOrder is not null && existingOrder.WaiterId != waiterId)
                    {
                        var ownerName = await _dbContext.Users
                            .Where(user => user.Id == existingOrder.WaiterId && user.TenantId == tenantId)
                            .Select(user => user.FullName)
                            .FirstOrDefaultAsync(cancellationToken);

                        throw new InvalidOperationException(
                            $"Bu masaya {ownerName ?? "başqa ofisiant"} xidmət edir.");
                    }
                }

                var menuItems = await _dbContext.MenuItems
                    .Where(x =>
                        x.TenantId == tenantId
                        && menuItemIds.Contains(x.Id)
                        && x.IsActive
                        && x.IsAvailable)
                    .Where(x => _dbContext.MenuCategories.Any(category =>
                        category.Id == x.MenuCategoryId && category.TenantId == tenantId && category.IsActive))
                    .ToListAsync(cancellationToken);

                if (menuItems.Count != menuItemIds.Length)
                    throw new InvalidOperationException(
                        "One or more menu items were not found or are unavailable.");

                var menuItemsById = menuItems.ToDictionary(x => x.Id);
                await EnsureCanRedeemAsync(tenant, customerId, request.Items, menuItemsById, cancellationToken);

                // Sətrin məntəqəsi: yeməyin öz məntəqəsi ?? kateqoriyanın ?? əsas mətbəx.
                // Passiv məntəqə nəzərə alınmır ki, sətir heç kimə görünməz qalmasın.
                var categoryIds = menuItems.Select(x => x.MenuCategoryId).Distinct().ToArray();
                var categoryStationIds = await _dbContext.MenuCategories
                    .Where(category => category.TenantId == tenantId && categoryIds.Contains(category.Id))
                    .ToDictionaryAsync(category => category.Id, category => category.StationId, cancellationToken);
                var activeStationIds = (await _dbContext.Stations
                    .Where(station => station.TenantId == tenantId && station.IsActive)
                    .Select(station => station.Id)
                    .ToListAsync(cancellationToken))
                    .ToHashSet();

                Guid? ResolveStationId(MenuItem menuItem)
                {
                    if (menuItem.StationId.HasValue && activeStationIds.Contains(menuItem.StationId.Value))
                        return menuItem.StationId;
                    var categoryStationId = categoryStationIds.GetValueOrDefault(menuItem.MenuCategoryId);
                    return categoryStationId.HasValue && activeStationIds.Contains(categoryStationId.Value)
                        ? categoryStationId
                        : null;
                }

                // Rezervdə razılaşdırılan qiymət dəyişmir; adi sifarişdə menyunun indiki qiyməti götürülür.
                decimal PriceOf(MenuItem menuItem) =>
                    dueReservation?.Items.First(item => item.MenuItemId == menuItem.Id).UnitPrice ?? menuItem.Price;

                var recipesByMenuItemId =
                    new Dictionary<Guid, List<RecipeItem>>();

                var ingredientsById =
                    new Dictionary<Guid, Ingredient>();

                if (tenant.StockControlEnabled)
                {
                    var recipes = await _dbContext.RecipeItems
                        .Where(x =>
                            x.TenantId == tenantId
                            && menuItemIds.Contains(x.MenuItemId))
                        .ToListAsync(cancellationToken);

                    recipesByMenuItemId = recipes
                        .GroupBy(x => x.MenuItemId)
                        .ToDictionary(x => x.Key, x => x.ToList());

                    foreach (var menuItemId in menuItemIds)
                    {
                        if (!recipesByMenuItemId.ContainsKey(menuItemId))
                        {
                            throw new InvalidOperationException(
                                "A menu item cannot be ordered because its recipe is missing.");
                        }
                    }

                    var ingredientIds = recipes
                        .Select(x => x.IngredientId)
                        .Distinct()
                        .ToArray();

                    var ingredients = await _dbContext.Ingredients
                        .Where(x =>
                            x.TenantId == tenantId
                            && ingredientIds.Contains(x.Id)
                            && x.IsActive)
                        .ToListAsync(cancellationToken);

                    ingredientsById = ingredients.ToDictionary(x => x.Id);

                    if (ingredientsById.Count != ingredientIds.Length)
                        throw new InvalidOperationException(
                            "A recipe contains an ingredient that is missing or inactive.");

                    var requiredQuantities = new Dictionary<Guid, decimal>();

                    foreach (var requestedItem in request.Items)
                    {
                        foreach (var recipe in recipesByMenuItemId[requestedItem.MenuItemId])
                        {
                            var required =
                                recipe.QuantityRequired * requestedItem.Quantity;

                            requiredQuantities[recipe.IngredientId] =
                                requiredQuantities.GetValueOrDefault(recipe.IngredientId)
                                + required;
                        }
                    }

                    foreach (var required in requiredQuantities)
                    {
                        if (ingredientsById[required.Key].CurrentQuantity < required.Value)
                        {
                            throw new InvalidOperationException(
                                "There is not enough stock to place this order.");
                        }
                    }
                }

                var addedToExisting = existingOrder is not null;

                var order = existingOrder ?? new RestaurantOrder(
                    tenantId,
                    table.Id,
                    waiterId,
                    request.Notes);

                if (!addedToExisting && request.ServiceCharge)
                    order.SetServiceCharge(true, tenant.ServiceChargePercent);

                foreach (var requestedItem in request.Items)
                {
                    var menuItem = menuItemsById[requestedItem.MenuItemId];
                    var redeemedPoints = requestedItem.Redeem ? menuItem.RewardPoints!.Value * requestedItem.Quantity : 0;

                    var orderItem = order.AddItem(
                        menuItem.Id,
                        menuItem.Name,
                        requestedItem.Redeem ? 0 : PriceOf(menuItem),
                        requestedItem.Quantity,
                        requestedItem.Notes,
                        ResolveStationId(menuItem),
                        customerId,
                        redeemedPoints);

                    if (redeemedPoints > 0)
                        _dbContext.CustomerPointTransactions.Add(CustomerPointTransaction.Redeemed(
                            customerId!.Value, tenantId, order.Id, orderItem.Id, redeemedPoints));

                    if (addedToExisting)
                        _dbContext.OrderItems.Add(orderItem);

                    if (!tenant.StockControlEnabled)
                        continue;

                    foreach (var recipe in recipesByMenuItemId[menuItem.Id])
                    {
                        var quantityToConsume =
                            recipe.QuantityRequired * requestedItem.Quantity;

                        var movement = ingredientsById[recipe.IngredientId]
                            .ApplyMovement(
                                -quantityToConsume,
                                StockMovementType.Consumed,
                                waiterId,
                                $"Consumed for order {order.Id}",
                                orderItem.Id);

                        _dbContext.StockMovements.Add(movement);
                    }
                }

                if (!addedToExisting)
                    _dbContext.RestaurantOrders.Add(order);

                await AttachReservationAsync(order, customerId, dueReservation?.Id, cancellationToken);

                await _dbContext.SaveChangesAsync(cancellationToken);
                await transaction.CommitAsync(cancellationToken);

                return new CreateRestaurantOrderResult(order.Id, addedToExisting, waiterId, table.Number);
            }
            catch
            {
                await transaction.DisposeAsync();
                throw;
            }
        }

        // Bu masanın indiki rezervini hesaba bağlayır: ya müştərinin öz rezervidir, ya da işçi "gəldi" qeyd edib.
        private async Task AttachReservationAsync(
            RestaurantOrder order, Guid? customerId, Guid? dueReservationId, CancellationToken cancellationToken)
        {
            if (order.ReservationId.HasValue && dueReservationId is null) return;

            var now = DateTimeOffset.UtcNow;
            var soon = now.AddMinutes(30);
            var reservation = await _dbContext.Reservations
                .Include(x => x.Items)
                .Where(x => x.TenantId == order.TenantId && x.TableId == order.TableId)
                .Where(x => x.Status == ReservationStatus.Confirmed || x.Status == ReservationStatus.Seated)
                .Where(x => x.RestaurantOrderId == null || x.RestaurantOrderId == order.Id)
                .Where(x => dueReservationId != null
                    ? x.Id == dueReservationId && x.SentToKitchenAt == null
                    : x.StartsAt <= soon && (x.EndsAt == null || x.EndsAt > now)
                        && (x.Status == ReservationStatus.Seated || x.CustomerId == customerId))
                .OrderBy(x => x.StartsAt)
                .FirstOrDefaultAsync(cancellationToken);
            if (reservation is null)
            {
                if (dueReservationId.HasValue)
                    throw new InvalidOperationException("Rezerv artıq aktiv deyil və ya yeməkləri göndərilib.");
                return;
            }

            order.AttachReservation(reservation.Id, reservation.PaidAmount);
            reservation.AttachOrder(order.Id);
            if (dueReservationId.HasValue) reservation.MarkSentToKitchen(now);
        }

        // Ən az açıq hesabı olan aktiv ofisiant; ofisiant yoxdursa null.
        private async Task<Guid?> PickLeastBusyWaiterAsync(Guid tenantId, CancellationToken cancellationToken)
        {
            var waiterIds = await ActiveWaitersQuery(tenantId)
                .Select(user => user.Id)
                .ToListAsync(cancellationToken);
            if (waiterIds.Count == 0) return null;

            var openCounts = await _dbContext.RestaurantOrders
                .Where(order => order.TenantId == tenantId
                    && order.Status == OrderStatus.Open
                    && waiterIds.Contains(order.WaiterId))
                .GroupBy(order => order.WaiterId)
                .Select(group => new { WaiterId = group.Key, Count = group.Count() })
                .ToDictionaryAsync(x => x.WaiterId, x => x.Count, cancellationToken);

            return waiterIds.OrderBy(id => openCounts.GetValueOrDefault(id)).First();
        }
    }
}
