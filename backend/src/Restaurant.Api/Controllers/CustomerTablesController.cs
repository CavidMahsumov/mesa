using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Restaurant.Application.Features.Tables.Queries;

namespace Restaurant.Api.Controllers;

[ApiController]
[Route("api/customer/tables")]
[Authorize(Policy = "Customer")]
public sealed class CustomerTablesController(ITableQueryService tableQueryService) : ControllerBase
{
    [HttpGet("{qrToken}")]
    public async Task<IActionResult> GetByQr(string qrToken, CancellationToken cancellationToken)
    {
        var table = await tableQueryService.FindByQrTokenAsync(qrToken, cancellationToken);
        return table is null
            ? NotFound(new { message = "Bu QR kod heç bir aktiv masaya aid deyil." })
            : Ok(table);
    }
}

