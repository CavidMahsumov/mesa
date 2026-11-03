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
                .Select(table=>new TableDto(
                   table.Id,
                   table.Number,
                   table.Capacity,
                   table.PositionX,
                   table.PositionY,
                   table.IsActive,
                   null,
                   null
                    )).ToListAsync(cancellationToken);

            // Masanın sahibi — onun ən köhnə açıq hesabını açan ofisiantdır.
            var openOrders = await _dbContext.RestaurantOrders
                .AsNoTracking()
                .Where(order => order.TenantId == tenantId && order.Status == OrderStatus.Open)
                .OrderBy(order => order.CreatedAt)
                .Select(order => new { order.TableId, order.WaiterId })
                .ToListAsync(cancellationToken);
            var waiterByTable = openOrders
                .GroupBy(order => order.TableId)
                .ToDictionary(group => group.Key, group => group.First().WaiterId);

            var waiterIds = waiterByTable.Values.Distinct().ToArray();
            var waiterNames = await _dbContext.Users
                .AsNoTracking()
                .Where(user => user.TenantId == tenantId && waiterIds.Contains(user.Id))
                .ToDictionaryAsync(user => user.Id, user => user.FullName, cancellationToken);

            return tables
                .Select(table => waiterByTable.TryGetValue(table.Id, out var waiterId)
                    ? table with { CurrentWaiterId = waiterId, CurrentWaiterName = waiterNames.GetValueOrDefault(waiterId) }
                    : table)
                .ToList();
        }
    }
}
