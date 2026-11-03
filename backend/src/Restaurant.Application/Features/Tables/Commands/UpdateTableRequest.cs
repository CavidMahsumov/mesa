namespace Restaurant.Application.Features.Tables.Commands;

public sealed record UpdateTableRequest(
    int Number,
    int Capacity,
    decimal PositionX,
    decimal PositionY);
