using Microsoft.EntityFrameworkCore;
using Restaurant.Application.Features.Tables.Commands;
using Restaurant.Application.Features.Tables.Dtos;
using Restaurant.Domain.Entities;
using Restaurant.Infrastructure.Persistence;
using System;
using System.Collections.Generic;
using System.Linq;
using System.Text;
using System.Threading.Tasks;

namespace Restaurant.Infrastructure.Features.Tables
{
    public class TableCommandService:ITableCommandService
    {
        private readonly RestaurantDbContext _dbContext;

        public TableCommandService(RestaurantDbContext dbContext)
        {
            _dbContext = dbContext;
        }

        public async Task<TableDto?> CreateAsync(Guid tenantId, CreateTableRequest tableRequest, CancellationToken cancellationToken = default)
        {
            var numberAlreadyExists=await _dbContext.Tables
                .AnyAsync(table=>table.TenantId==tenantId
                          && table.Number==tableRequest.Number,cancellationToken);

            if (numberAlreadyExists)
                return null;

            var table = new Table(tenantId, tableRequest.Number, tableRequest.Capacity, tableRequest.PositionX, tableRequest.PositionY);

            _dbContext.Tables.Add(table);
            await _dbContext.SaveChangesAsync(cancellationToken);


            return new TableDto(table.Id, table.Number, table.Capacity, table.PositionX, table.PositionY, table.IsActive,QrToken:table.QrToken);

        }
        public async Task<string?> RegenerateQrTokenAsync(Guid tenantId, Guid tableId, CancellationToken cancellationToken = default)
        {
            var table = await _dbContext.Tables
                .SingleOrDefaultAsync(candidate => candidate.Id == tableId && candidate.TenantId == tenantId, cancellationToken);
            if (table is null) return null;

            table.RegenerateQrToken();
            await _dbContext.SaveChangesAsync(cancellationToken);
            return table.QrToken;
        }

        public async Task<TableUpdateResult> UpdateAsync(
            Guid tenantId,
            Guid tableId,
            UpdateTableRequest tableRequest,
            CancellationToken cancellationToken = default)
        {
            var table = await _dbContext.Tables
                .SingleOrDefaultAsync(candidate => candidate.Id == tableId && candidate.TenantId == tenantId,
                    cancellationToken);

            if (table is null)
                return new TableUpdateResult(TableUpdateStatus.NotFound, null);

            var numberAlreadyExists = await _dbContext.Tables
                .AnyAsync(candidate => candidate.TenantId == tenantId
                    && candidate.Id != tableId
                    && candidate.Number == tableRequest.Number,
                    cancellationToken);

            if (numberAlreadyExists)
                return new TableUpdateResult(TableUpdateStatus.NumberAlreadyExists, null);

            table.UpdateDetails(
                tableRequest.Number,
                tableRequest.Capacity,
                tableRequest.PositionX,
                tableRequest.PositionY);

            await _dbContext.SaveChangesAsync(cancellationToken);

            return new TableUpdateResult(
                TableUpdateStatus.Updated,
                new TableDto(table.Id, table.Number, table.Capacity, table.PositionX, table.PositionY, table.IsActive,QrToken:table.QrToken));
        }
    }
}
