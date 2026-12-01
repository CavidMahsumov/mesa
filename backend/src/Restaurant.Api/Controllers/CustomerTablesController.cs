using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Restaurant.Application.Features.MenuCategories.Queries;
using Restaurant.Application.Features.MenuItems.Queries;
using Restaurant.Application.Features.Tables.Queries;

namespace Restaurant.Api.Controllers;

// Müştəri masadakı QR-ı oxuyanda: hansı restoranda, hansı masadadır və menyu.
[ApiController]
[Route("api/customer/tables")]
[Authorize(Policy = "Customer")]
public sealed class CustomerTablesController(
    ITableQueryService tableQueryService,
    IMenuCategoryQueryService menuCategoryQueryService,
    IMenuItemQueryService menuItemQueryService) : ControllerBase
{
    [HttpGet("{qrToken}")]
    public async Task<IActionResult> GetByQr(string qrToken, CancellationToken cancellationToken)
    {
        var table = await tableQueryService.FindByQrTokenAsync(qrToken, cancellationToken);
        return table is null
            ? NotFound(new { message = "Bu QR kod heç bir aktiv masaya aid deyil." })
            : Ok(table);
    }

    // Restoran QR-dan tapılır; yalnız aktiv kateqoriyalar və sifariş verilə bilən yeməklər göstərilir.
    [HttpGet("{qrToken}/menu")]
    public async Task<IActionResult> GetMenu(string qrToken, CancellationToken cancellationToken)
    {
        var table = await tableQueryService.FindByQrTokenAsync(qrToken, cancellationToken);
        if (table is null)
            return NotFound(new { message = "Bu QR kod heç bir aktiv masaya aid deyil." });

        var categories = (await menuCategoryQueryService.GetAllAsync(table.RestaurantId, cancellationToken))
            .Where(category => category.IsActive)
            .OrderBy(category => category.SortOrder)
            .ToArray();
        var items = await menuItemQueryService.GetOrderableAsync(table.RestaurantId, cancellationToken);

        return Ok(new { table, categories, items });
    }
}
