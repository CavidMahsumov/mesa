using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Restaurant.Application.Features.Ingredients.Commands;
using Restaurant.Application.Features.Ingredients.Queries;
using System.Runtime.CompilerServices;
using System.Security.Claims;
using System.IdentityModel.Tokens.Jwt;

namespace Restaurant.Api.Controllers
{
    [ApiController]
    [Route("api/ingredients")]
    [Authorize(Roles = "Admin")]
    public class IngredientsController : ControllerBase
    {
        private readonly IIngredientQueryService _queryService;
        private readonly IIngredientCommandService _commandService;

        public IngredientsController(IIngredientQueryService queryService, IIngredientCommandService commandService)
        {
            _queryService = queryService;
            _commandService = commandService;
        }

        [HttpGet]
        public async Task<IActionResult> GetAll(
        CancellationToken cancellationToken)
        {
            if (!TryGetTenantId(out var tenantId))
                return Forbid();

            var ingredients = await _queryService.GetAllAsync(
                tenantId,
                cancellationToken);

            return Ok(ingredients);
        }

        [HttpPost]
        public async Task<IActionResult> Create(
        [FromBody] CreateIngredientRequest request,
        CancellationToken cancellationToken)
        {
            if (!TryGetTenantId(out var tenantId))
                return Forbid();

            try
            {
                var ingredient = await _commandService.CreateAsync(
                    tenantId,
                    request,
                    cancellationToken);

                return StatusCode(StatusCodes.Status201Created, ingredient);
            }
            catch (ArgumentException exception)
            {
                return BadRequest(new { message = exception.Message });
            }
            catch (InvalidOperationException exception)
            {
                return Conflict(new { message = exception.Message });
            }
        }

        [HttpPost("{ingredientId:guid}/restock")]
        public async Task<IActionResult> Restock(
            Guid ingredientId,
            [FromBody] RestockIngredientRequest request,
            CancellationToken cancellationToken)
        {
            if (!TryGetTenantId(out var tenantId)
                || !Guid.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier)
                    ?? User.FindFirstValue(JwtRegisteredClaimNames.Sub), out var userId))
                return Forbid();

            try
            {
                var result = await _commandService.RestockAsync(tenantId, ingredientId, userId, request, cancellationToken);
                return result is null ? NotFound(new { message = "Ingredient was not found." }) : Ok(result);
            }
            catch (ArgumentException exception)
            {
                return BadRequest(new { message = exception.Message });
            }
        }

        [HttpPut("{ingredientId:guid}")]
        public async Task<IActionResult> Update(
            Guid ingredientId,
            [FromBody] UpdateIngredientRequest request,
            CancellationToken cancellationToken)
        {
            if (!TryGetTenantId(out var tenantId)) return Forbid();
            return await RunAsync(() => _commandService.UpdateAsync(tenantId, ingredientId, request, cancellationToken));
        }

        // Silmək əvəzinə deaktiv edirik: köhnə hərəkətlər və reseptlər bu inqrediyentə istinad edir.
        [HttpPut("{ingredientId:guid}/active")]
        public async Task<IActionResult> SetActive(
            Guid ingredientId,
            [FromBody] SetIngredientActiveRequest request,
            CancellationToken cancellationToken)
        {
            if (!TryGetTenantId(out var tenantId)) return Forbid();
            return await RunAsync(() => _commandService.SetActiveAsync(tenantId, ingredientId, request.IsActive, cancellationToken));
        }

        [HttpPost("{ingredientId:guid}/count")]
        public async Task<IActionResult> Count(
            Guid ingredientId,
            [FromBody] CountIngredientRequest request,
            CancellationToken cancellationToken)
        {
            if (!TryGetTenantId(out var tenantId) || !TryGetUserId(out var userId)) return Forbid();
            return await RunAsync(() => _commandService.CountAsync(tenantId, ingredientId, userId, request, cancellationToken));
        }

        [HttpPost("{ingredientId:guid}/waste")]
        public async Task<IActionResult> Waste(
            Guid ingredientId,
            [FromBody] WasteIngredientRequest request,
            CancellationToken cancellationToken)
        {
            if (!TryGetTenantId(out var tenantId) || !TryGetUserId(out var userId)) return Forbid();
            return await RunAsync(() => _commandService.WasteAsync(tenantId, ingredientId, userId, request, cancellationToken));
        }

        [HttpGet("{ingredientId:guid}/movements")]
        public async Task<IActionResult> GetMovements(
            Guid ingredientId,
            [FromQuery] int take,
            CancellationToken cancellationToken)
        {
            if (!TryGetTenantId(out var tenantId)) return Forbid();
            var movements = await _queryService.GetMovementsAsync(tenantId, ingredientId, take == 0 ? 50 : take, cancellationToken);
            return movements is null ? NotFound(new { message = "Ingredient was not found." }) : Ok(movements);
        }

        // Domen xətalarını ardıcıl HTTP cavablarına çevirir: tapılmadı → 404, səhv dəyər → 400, qayda pozuldu → 409.
        private async Task<IActionResult> RunAsync<T>(Func<Task<T?>> action) where T : class
        {
            try
            {
                var result = await action();
                return result is null ? NotFound(new { message = "Ingredient was not found." }) : Ok(result);
            }
            catch (ArgumentException exception)
            {
                return BadRequest(new { message = exception.Message });
            }
            catch (InvalidOperationException exception)
            {
                return Conflict(new { message = exception.Message });
            }
        }

        private bool TryGetUserId(out Guid userId) =>
            Guid.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier)
                ?? User.FindFirstValue(JwtRegisteredClaimNames.Sub), out userId);

        private bool TryGetTenantId(out Guid tenantId)
        {
            var tenantIdValue = User.FindFirstValue("tenant_id");
            return Guid.TryParse(tenantIdValue, out tenantId);
        }
    }
}
