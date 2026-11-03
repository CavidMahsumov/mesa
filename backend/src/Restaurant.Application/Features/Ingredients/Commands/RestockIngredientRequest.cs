namespace Restaurant.Application.Features.Ingredients.Commands;

public sealed record RestockIngredientRequest(decimal Quantity, string? Note = null);