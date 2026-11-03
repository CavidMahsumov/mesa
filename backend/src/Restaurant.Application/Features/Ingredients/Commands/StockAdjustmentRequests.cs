using Restaurant.Domain.Enums;

namespace Restaurant.Application.Features.Ingredients.Commands;

public sealed record UpdateIngredientRequest(string Name, UnitOfMeasure Unit, decimal MinimumQuantity = 0);

public sealed record SetIngredientActiveRequest(bool IsActive);

// Sayım: admin anbarda faktiki nə qədər olduğunu yazır, fərq düzəliş kimi qeyd olunur.
public sealed record CountIngredientRequest(decimal ActualQuantity, string? Note = null);

// Silinmə/itki: xarab olan, düşüb dağılan məhsul — müsbət miqdar yazılır, anbardan çıxılır.
public sealed record WasteIngredientRequest(decimal Quantity, string? Note = null);
