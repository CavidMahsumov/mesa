using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Restaurant.Application.Features.Reports;
using System.Security.Claims;

namespace Restaurant.Api.Controllers
{
    [ApiController]
    [Route("api/reports")]
    [Authorize(Roles ="Admin")]
    public class ReportsController : ControllerBase
    {
        private readonly IRevenueReportService _revenueReportService;

        public ReportsController(IRevenueReportService revenueReportService)
        {
            _revenueReportService = revenueReportService;
        }
        [HttpGet("revenue")]
        public async Task<IActionResult> GetRevenue([FromQuery] DateOnly from, [FromQuery] DateOnly to,CancellationToken cancellationToken)
        {
            if(!Guid.TryParse(User.FindFirstValue("tenant_id"),out var tenantId))
            {
                return Forbid();
            }
            if (from == default || to == default)
            {
                return BadRequest(new { message = "Both 'from' and 'to' dates are required (yyyy-MM-dd)." });
            }

            try
            {
                var report = await _revenueReportService.GetAsync(tenantId, from, to, cancellationToken);
                return Ok(report);
            }
            catch (ArgumentException ex)
            {
                return BadRequest(new { message = ex.Message });
            }


        
        }
    }
}
