using System;
using System.Collections.Generic;
using System.Linq;
using System.Text;
using System.Threading.Tasks;

namespace Restaurant.Application.Features.Reports
{
    public interface IRevenueReportService
    {
        Task<RevenueReportDto> GetAsync(Guid TenantId, DateOnly From, DateOnly To, CancellationToken cancellationToken = default);
    }
}
