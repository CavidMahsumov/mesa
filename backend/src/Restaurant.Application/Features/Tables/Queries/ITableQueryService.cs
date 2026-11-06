using Restaurant.Application.Features.Tables.Dtos;
using System;
using System.Collections.Generic;
using System.Linq;
using System.Text;
using System.Threading.Tasks;

namespace Restaurant.Application.Features.Tables.Queries
{
    public interface ITableQueryService
    {
        Task<IReadOnlyList<TableDto>> GetForTenantAsync(Guid tenantId, CancellationToken cancellationToken = default);
        Task<CustomerTableDto?> FindByQrTokenAsync(string qrToken, CancellationToken cancellationToken = default);


    }
}
