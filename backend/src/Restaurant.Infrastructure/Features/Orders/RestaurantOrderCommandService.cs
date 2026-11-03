using Microsoft.EntityFrameworkCore;
using Restaurant.Application.Features.Orders.Commands;
using Restaurant.Application.Features.Orders.Dtos;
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

        public RestaurantOrderCommandService(RestaurantDbContext dbContext)
        {
            _dbContext = dbContext;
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
                            item.StationId, stationName, stationIcon);
                    }).ToArray());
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

                await ReturnConsumedStockAsync(tenantId, [orderItemId], cancelledByUserId, cancellationToken);

                await _dbContext.SaveChangesAsync(cancellationToken);
                await transaction.CommitAsync(cancellationToken);
                return true;
            }
            catch
            {
                await transaction.RollbackAsync(cancellationToken);
                throw;
            }
        }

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
            await _dbContext.SaveChangesAsync(cancellationToken);
            return true;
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

                await ReturnConsumedStockAsync(tenantId, itemIdsToCancel, cancelledByUserId, cancellationToken);

                await _dbContext.SaveChangesAsync(cancellationToken);
                await transaction.CommitAsync(cancellationToken);
                return true;
            }
            catch
            {
                await transaction.RollbackAsync(cancellationToken);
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
                await transaction.RollbackAsync(cancellationToken);
                throw;
            }
        }

        private IQueryable<ApplicationUser> ActiveWaitersQuery(Guid tenantId) =>
            from user in _dbContext.Users
            join userRole in _dbContext.UserRoles on user.Id equals userRole.UserId
            join role in _dbContext.Roles on userRole.RoleId equals role.Id
            where user.TenantId == tenantId && user.IsActive && role.Name == "Waiter"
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
            CancellationToken cancellationToken)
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
            }
        }

        public async Task<CreateRestaurantOrderResult> CreateAsync(
            Guid tenantId,
            Guid waiterId,
            CreateRestaurantOrderRequest request,
            CancellationToken cancellationToken = default)
        {
            ArgumentNullException.ThrowIfNull(request);
            if (tenantId == Guid.Empty)
                throw new ArgumentException("Tenant ID cannot be empty.", nameof(tenantId));

            if (waiterId == Guid.Empty)
                throw new ArgumentException("Waiter ID cannot be empty.", nameof(waiterId));

            var waiterExists = await _dbContext.Users.AnyAsync(
                user => user.Id == waiterId && user.TenantId == tenantId && user.IsActive,
                cancellationToken);
            if (!waiterExists)
                throw new InvalidOperationException("Waiter was not found or is inactive.");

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

                if (existingOrder is not null && existingOrder.WaiterId != waiterId)
                {
                    var ownerName = await _dbContext.Users
                        .Where(user => user.Id == existingOrder.WaiterId && user.TenantId == tenantId)
                        .Select(user => user.FullName)
                        .FirstOrDefaultAsync(cancellationToken);

                    throw new InvalidOperationException(
                        $"Bu masaya {ownerName ?? "başqa ofisiant"} xidmət edir.");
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

                    var orderItem = order.AddItem(
                        menuItem.Id,
                        menuItem.Name,
                        menuItem.Price,
                        requestedItem.Quantity,
                        requestedItem.Notes,
                        ResolveStationId(menuItem));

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

                await _dbContext.SaveChangesAsync(cancellationToken);
                await transaction.CommitAsync(cancellationToken);

                return new CreateRestaurantOrderResult(order.Id, addedToExisting);
            }
            catch
            {
                await transaction.RollbackAsync(cancellationToken);
                throw;
            }
        }
    }
}