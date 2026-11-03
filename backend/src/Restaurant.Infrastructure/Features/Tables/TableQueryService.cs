using Microsoft.EntityFrameworkCore;
using Restaurant.Application.Features.Tables.Dtos;
using Restaurant.Application.Features.Tables.Queries;
using Restaurant.Domain.Enums;
using Restaurant.Infrastructure.Persistence;
using System;
using System.Collections.Generic;
using System.Linq;
using System.Text;
using System.Threading.Tasks;

namespace Restaurant.Infrastructure.Features.Tables
{
    public class TableQueryService : ITableQueryService
    {
        private readonly RestaurantDbContext _dbContext;
        public TableQueryService(RestaurantDbContext dbContext)
        {
            _dbContext = dbContext;
        }

        public async Task<IReadOnlyList<TableDto>> GetForTenantAsync(Guid tenantId, CancellationToken cancellationToken = default)
        {   
            var tables = await _dbContext.Tables
                .AsNoTracking()
                .Where(table => table.TenantId == tenantId && table.IsActive)
                .OrderBy(table => table.Number)
                .Select(table => new TableDto(
                   table.Id,
                   table.Number,
                   table.Capacity,
                   table.PositionX,
                   table.PositionY,
                   table.IsActive,
                   null,
                   null,
                   null,
                   null,
                   0
                    )).ToListAsync(cancellationToken);

            var openOrders = await _dbContext.RestaurantOrders
                .AsNoTracking()
                .Include(order => order.Items)
                .Where(order => order.TenantId == tenantId && order.Status == OrderStatus.Open)
                .OrderBy(order => order.CreatedAt)
                .ToListAsync(cancellationToken);
            var occupancyByTable = openOrders
                .GroupBy(order => order.TableId)
                .ToDictionary(group => group.Key, group => new
                {
                    group.First().WaiterId,
                    OpenedAt = group.First().CreatedAt,
                    Total = group.Sum(order => order.CalculateTotals().Total),
                    Cooking = group.SelectMany(order => order.Items)
                        .Count(item => !item.CancelledAt.HasValue && item.KitchenStatus != KitchenStatus.Ready),
                });

            var waiterIds = occupancyByTable.Values.Select(occupancy => occupancy.WaiterId).Distinct().ToArray();
            var waiterNames = await _dbContext.Users
                .AsNoTracking()
                .Where(user => user.TenantId == tenantId && waiterIds.Contains(user.Id))
                .ToDictionaryAsync(user => user.Id, user => user.FullName, cancellationToken);

            return tables
                .Select(table => occupancyByTable.TryGetValue(table.Id, out var occupancy)
                    ? table with
                    {
                        CurrentWaiterId = occupancy.WaiterId,
                        CurrentWaiterName = waiterNames.GetValueOrDefault(occupancy.WaiterId),
                        OpenOrderTotal = occupancy.Total,
                        OpenedAt = occupancy.OpenedAt,
                        CookingItemCount = occupancy.Cooking,
                    }
                    : table)
                .ToList();
        }
    }
}