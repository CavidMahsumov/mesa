using Restaurant.Application.Features.Tables.Dtos;
using System;
using System.Collections.Generic;
using System.Linq;
using System.Text;
using System.Threading.Tasks;

namespace Restaurant.Application.Features.Tables.Commands
{
    public interface ITableCommandService
    {
        Task<TableDto?> CreateAsync(Guid tenantId, CreateTableRequest tableRequest, CancellationToken cancellationToken = default);
        Task<TableUpdateResult> UpdateAsync(Guid tenantId, Guid tableId, UpdateTableRequest tableRequest, CancellationToken cancellationToken = default);
        Task<string?> RegenerateQrTokenAsync(Guid tenantId, Guid tableId, CancellationToken cancellationToken = default);
    }
}
