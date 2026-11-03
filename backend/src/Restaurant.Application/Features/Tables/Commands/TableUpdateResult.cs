using Restaurant.Application.Features.Tables.Dtos;

namespace Restaurant.Application.Features.Tables.Commands;

public enum TableUpdateStatus
{
    Updated,
    NotFound,
    NumberAlreadyExists
}

public sealed record TableUpdateResult(TableUpdateStatus Status, TableDto? Table);
