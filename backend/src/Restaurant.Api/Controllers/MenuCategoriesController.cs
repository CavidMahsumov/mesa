using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Restaurant.Application.Features.MenuCategories.Commands;
using Restaurant.Application.Features.MenuCategories.Dtos;
using Restaurant.Application.Features.MenuCategories.Queries;

namespace Restaurant.Api.Controllers
{
    [ApiController]
    [Route("api/menu-categories")]
    [Authorize]
    public class MenuCategoriesController : ControllerBase
    {
        private readonly IMenuCategoryQueryService _queryService;
        private readonly IMenuCategoryCommandService _commandService;

        public MenuCategoriesController(
            IMenuCategoryQueryService queryService,
            IMenuCategoryCommandService commandService)
        {
            _queryService = queryService;
            _commandService = commandService;
        }

        [HttpGet]
        public async Task<ActionResult<IReadOnlyList<MenuCategoryDto>>> GetAll(
            CancellationToken cancellationToken)
        {
            if (!TryGetTenantId(out var tenantId))
                return Forbid();

            var categories = await _queryService.GetAllAsync(
                tenantId,
                cancellationToken);

            if (!User.IsInRole("Admin"))
                categories = categories.Where(category => category.IsActive).ToArray();

            return Ok(categories);
        }

        [HttpGet("{categoryId:guid}")]
        public async Task<ActionResult<MenuCategoryDto>> GetById(
            Guid categoryId,
            CancellationToken cancellationToken)
        {
            if (!TryGetTenantId(out var tenantId))
                return Forbid();

            var category = await _queryService.GetByIdAsync(
                tenantId,
                categoryId,
                cancellationToken);

            if (category is null || (!User.IsInRole("Admin") && !category.IsActive))
                return NotFound();

            return Ok(category);
        }

        [HttpPost]
        [Authorize(Roles = "Admin")]
        public async Task<ActionResult<MenuCategoryDto>> Create(
            CreateMenuCategoryRequest request,
            CancellationToken cancellationToken)
        {
            if (!TryGetTenantId(out var tenantId))
                return Forbid();

            try
            {
                var category = await _commandService.CreateAsync(
                    tenantId,
                    request,
                    cancellationToken);

                return CreatedAtAction(
                    nameof(GetById),
                    new { categoryId = category.Id },
                    category);
            }
            catch (ArgumentException exception)
            {
                return BadRequest(new { message = exception.Message });
            }
        }

        [HttpPut("{categoryId:guid}")]
        [Authorize(Roles = "Admin")]
        public async Task<ActionResult<MenuCategoryDto>> Update(
            Guid categoryId,
            UpdateMenuCategoryRequest request,
            CancellationToken cancellationToken)
        {
            if (!TryGetTenantId(out var tenantId))
                return Forbid();

            try
            {
                var category = await _commandService.UpdateAsync(
                    tenantId,
                    categoryId,
                    request,
                    cancellationToken);

                return category is null ? NotFound() : Ok(category);
            }
            catch (ArgumentException exception)
            {
                return BadRequest(new { message = exception.Message });
            }
        }

        [HttpDelete("{categoryId:guid}")]
        [Authorize(Roles = "Admin")]
        public async Task<IActionResult> Delete(Guid categoryId, CancellationToken cancellationToken)
        {
            if (!TryGetTenantId(out var tenantId))
                return Forbid();

            try
            {
                return await _commandService.DeleteAsync(tenantId, categoryId, cancellationToken)
                    ? NoContent()
                    : NotFound(new { message = "Kateqoriya tapılmadı." });
            }
            catch (InvalidOperationException exception)
            {
                return Conflict(new { message = exception.Message });
            }
        }

        [HttpPut("{categoryId:guid}/active")]
        [Authorize(Roles = "Admin")]
        public async Task<IActionResult> SetActive(
            Guid categoryId,
            [FromBody] bool isActive,
            CancellationToken cancellationToken)
        {
            if (!TryGetTenantId(out var tenantId))
                return Forbid();

            var updated = await _commandService.SetActiveAsync(
                tenantId,
                categoryId,
                isActive,
                cancellationToken);

            return updated ? NoContent() : NotFound();
        }

        private bool TryGetTenantId(out Guid tenantId)
        {
            var tenantClaim = User.FindFirst("tenant_id")?.Value;
            return Guid.TryParse(tenantClaim, out tenantId);
        }
    }
}
