using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Restaurant.Application.Features.MenuItems.Commands;
using Restaurant.Application.Features.MenuItems.Dtos;
using Restaurant.Application.Features.MenuItems.Queries;
using System.ComponentModel.Design;

namespace Restaurant.Api.Controllers
{
    [ApiController]
    [Route("api/menu-items")]
    [Authorize]
    public class MenuItemsController : ControllerBase
    {
        private readonly IMenuItemQueryService _queryService;
        private readonly IMenuItemCommandService _commandService;

        public MenuItemsController(
            IMenuItemQueryService queryService,
            IMenuItemCommandService commandService)
        {
            _queryService = queryService;
            _commandService = commandService;
        }

        [HttpGet]
        public async Task<ActionResult<IReadOnlyList<MenuItemDto>>> GetAll(
            CancellationToken cancellationToken)
        {
            if (!TryGetTenantId(out var tenantId))
                return Forbid();

            var items = await _queryService.GetAllAsync(tenantId, cancellationToken);
            return Ok(items);
        }

        [HttpGet("{menuItemId:guid}")]
        public async Task<ActionResult<MenuItemDto>> GetById(
            Guid menuItemId,
            CancellationToken cancellationToken)
        {
            if (!TryGetTenantId(out var tenantId))
                return Forbid();

            var item = await _queryService.GetByIdAsync(
                tenantId,
                menuItemId,
                cancellationToken);

            return item is null ? NotFound() : Ok(item);
        }

        [HttpPost]
        [Authorize(Roles = "Admin")]
        public async Task<ActionResult<MenuItemDto>> Create(
            CreateMenuItemRequest request,
            CancellationToken cancellationToken)
        {
            if (!TryGetTenantId(out var tenantId))
                return Forbid();

            try
            {
                var item = await _commandService.CreateAsync(
                    tenantId,
                    request,
                    cancellationToken);

                return CreatedAtAction(
                    nameof(GetById),
                    new { menuItemId = item.Id },
                    item);
            }
            catch (ArgumentException exception)
            {
                return BadRequest(new { message = exception.Message });
            }
            catch (InvalidOperationException exception)
            {
                return BadRequest(new { message = exception.Message });
            }
        }

        [HttpPut("{menuItemId:guid}")]
        [Authorize(Roles = "Admin")]
        public async Task<ActionResult<MenuItemDto>> Update(
            Guid menuItemId,
            UpdateMenuItemRequest request,
            CancellationToken cancellationToken)
        {
            if (!TryGetTenantId(out var tenantId))
                return Forbid();

            try
            {
                var item = await _commandService.UpdateAsync(
                    tenantId,
                    menuItemId,
                    request,
                    cancellationToken);

                return item is null ? NotFound() : Ok(item);
            }
            catch (ArgumentException exception)
            {
                return BadRequest(new { message = exception.Message });
            }
            catch (InvalidOperationException exception)
            {
                return BadRequest(new { message = exception.Message });
            }
        }

        [HttpPut("{menuItemId:guid}/availability")]
        [Authorize(Roles = "Admin")]
        public async Task<IActionResult> SetAvailability(
            Guid menuItemId,
            [FromBody] bool isAvailable,
            CancellationToken cancellationToken)
        {
            if (!TryGetTenantId(out var tenantId))
                return Forbid();

            var updated = await _commandService.SetAvailabilityAsync(
                tenantId,
                menuItemId,
                isAvailable,
                cancellationToken);

            return updated ? NoContent() : NotFound();
        }

        [HttpDelete("{menuItemId:guid}")]
        [Authorize(Roles = "Admin")]
        public async Task<IActionResult> Deactivate(
            Guid menuItemId,
            CancellationToken cancellationToken)
        {
            if (!TryGetTenantId(out var tenantId))
                return Forbid();

            var deactivated = await _commandService.DeactivateAsync(
                tenantId,
                menuItemId,
                cancellationToken);

            return deactivated ? NoContent() : NotFound();
        }

        private bool TryGetTenantId(out Guid tenantId)
        {
            var tenantClaim = User.FindFirst("tenant_id")?.Value;
            return Guid.TryParse(tenantClaim, out tenantId);
        }
    }
}
