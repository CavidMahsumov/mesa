using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Restaurant.Application.Features.Tables.Commands;
using Restaurant.Application.Features.Tables.Dtos;
using Restaurant.Application.Features.Tables.Queries;

namespace Restaurant.Api.Controllers
{
    [ApiController]
    [Route("api/tables")]
    [Authorize]
    public sealed class TablesController : ControllerBase
    {
        private readonly ITableQueryService _tableQueryService;
        private readonly ITableCommandService _tableCommandService;

        public TablesController(ITableQueryService tableQueryService, ITableCommandService tableCommandService)
        {
            _tableQueryService = tableQueryService;
            _tableCommandService = tableCommandService;
        }

        [HttpGet]
        public async Task<ActionResult<IReadOnlyList<TableDto>>>GetTables(CancellationToken cancellationToken)
        {
            var tenantIdValue=User.FindFirst("tenant_id")?.Value;
            if(!Guid.TryParse(tenantIdValue,out var tenantId))
            {
                return Unauthorized();
            }
            var tables = await _tableQueryService.GetForTenantAsync(tenantId, cancellationToken);
            return Ok(tables);
        }

        [HttpPost]
        [Authorize(Roles = "Admin")]
        public async Task<ActionResult<TableDto>>CreateTable(CreateTableRequest tableRequest,
            CancellationToken cancellationToken)
        {
            if(!TryGetTenantId(out Guid tenantId))
            {
                return Unauthorized();
            }
            if(tableRequest.Number<=0 || tableRequest.Capacity<=0 ||tableRequest.PositionX is <0 or > 100 || tableRequest.PositionY is <0 or > 100)
            {
                return BadRequest(new
                {
                    message= "Table number and capacity must be greater than zero, and positions must be between 0 and 100."
                });
            }

            var table = await _tableCommandService.CreateAsync(tenantId, tableRequest, cancellationToken);

            if (table is null) {
                return Conflict(new
                {
                    message = "This table number is already in use for this restaurant."
                });
            }
            return StatusCode(StatusCodes.Status201Created, table);
        }

        [HttpPut("{id:guid}")]
        [Authorize(Roles = "Admin")]
        public async Task<ActionResult<TableDto>> UpdateTable(
            Guid id,
            UpdateTableRequest tableRequest,
            CancellationToken cancellationToken)
        {
            if (!TryGetTenantId(out var tenantId))
                return Unauthorized();

            if (tableRequest.Number <= 0
                || tableRequest.Capacity <= 0
                || tableRequest.PositionX is < 0 or > 100
                || tableRequest.PositionY is < 0 or > 100)
            {
                return BadRequest(new
                {
                    message = "Table number and capacity must be greater than zero, and positions must be between 0 and 100."
                });
            }

            var result = await _tableCommandService.UpdateAsync(tenantId, id, tableRequest, cancellationToken);

            return result.Status switch
            {
                TableUpdateStatus.Updated => Ok(result.Table),
                TableUpdateStatus.NotFound => NotFound(new { message = "Table was not found for this restaurant." }),
                TableUpdateStatus.NumberAlreadyExists => Conflict(new { message = "This table number is already in use for this restaurant." }),
                _ => Problem()
            };
        }

        [HttpDelete("{id:guid}")]
        [Authorize(Roles = "Admin")]
        public async Task<IActionResult> DeleteTable(Guid id, CancellationToken cancellationToken)
        {
            if (!TryGetTenantId(out var tenantId))
                return Unauthorized();

            try
            {
                return await _tableCommandService.DeleteAsync(tenantId, id, cancellationToken)
                    ? NoContent()
                    : NotFound(new { message = "Masa tapılmadı." });
            }
            catch (InvalidOperationException exception)
            {
                return Conflict(new { message = exception.Message });
            }
        }

        [HttpPost("{id:guid}/qr/regenerate")]
        [Authorize(Roles = "Admin")]
        public async Task<IActionResult> RegenerateQr(Guid id, CancellationToken cancellationToken)
        {
            if (!TryGetTenantId(out var tenantId))
                return Unauthorized();

            var qrToken = await _tableCommandService.RegenerateQrTokenAsync(tenantId, id, cancellationToken);
            return qrToken is null
                ? NotFound(new { message = "Table was not found for this restaurant." })
                : Ok(new { qrToken });
        }

        private bool TryGetTenantId(out Guid tenantId)
        {
            return Guid.TryParse(
                User.FindFirst("tenant_id")?.Value,
                out tenantId);
        }


    }
}
