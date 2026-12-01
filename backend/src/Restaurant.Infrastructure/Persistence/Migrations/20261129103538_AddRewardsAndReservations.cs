using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Restaurant.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddRewardsAndReservations : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_CustomerPointTransactions_CustomerId_RestaurantOrderId_Type",
                table: "CustomerPointTransactions");

            migrationBuilder.AddColumn<decimal>(
                name: "ReservationDeposit",
                table: "Tenants",
                type: "numeric(10,2)",
                precision: 10,
                scale: 2,
                nullable: false,
                defaultValue: 10m);

            migrationBuilder.AddColumn<int>(
                name: "ReservationDurationMinutes",
                table: "Tenants",
                type: "integer",
                nullable: false,
                defaultValue: 120);

            migrationBuilder.AddColumn<int>(
                name: "ReservationFreeCancelHours",
                table: "Tenants",
                type: "integer",
                nullable: false,
                defaultValue: 6);

            migrationBuilder.AddColumn<int>(
                name: "ReservationKitchenLeadMinutes",
                table: "Tenants",
                type: "integer",
                nullable: false,
                defaultValue: 20);

            migrationBuilder.AddColumn<int>(
                name: "ReservationPrepayPercent",
                table: "Tenants",
                type: "integer",
                nullable: false,
                defaultValue: 30);

            migrationBuilder.AddColumn<bool>(
                name: "ReservationsEnabled",
                table: "Tenants",
                type: "boolean",
                nullable: false,
                defaultValue: false);

            migrationBuilder.AddColumn<decimal>(
                name: "PrepaidAmount",
                table: "RestaurantOrders",
                type: "numeric(10,2)",
                precision: 10,
                scale: 2,
                nullable: false,
                defaultValue: 0m);

            migrationBuilder.AddColumn<Guid>(
                name: "ReservationId",
                table: "RestaurantOrders",
                type: "uuid",
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "RedeemedPoints",
                table: "OrderItems",
                type: "integer",
                nullable: false,
                defaultValue: 0);

            migrationBuilder.AddColumn<DateTimeOffset>(
                name: "ServedAt",
                table: "OrderItems",
                type: "timestamp with time zone",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "WasteReason",
                table: "OrderItems",
                type: "character varying(200)",
                maxLength: 200,
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "RewardPoints",
                table: "MenuItems",
                type: "integer",
                nullable: true);

            migrationBuilder.AddColumn<Guid>(
                name: "OrderItemId",
                table: "CustomerPointTransactions",
                type: "uuid",
                nullable: true);

            migrationBuilder.CreateTable(
                name: "Reservations",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    TenantId = table.Column<Guid>(type: "uuid", nullable: false),
                    CustomerId = table.Column<Guid>(type: "uuid", nullable: false),
                    TableId = table.Column<Guid>(type: "uuid", nullable: false),
                    PartySize = table.Column<int>(type: "integer", nullable: false),
                    StartsAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    EndsAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                    Status = table.Column<int>(type: "integer", nullable: false),
                    Notes = table.Column<string>(type: "character varying(300)", maxLength: 300, nullable: true),
                    CreatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    SeatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                    CancelledAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                    FreeCancelUntil = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    PaidAmount = table.Column<decimal>(type: "numeric(10,2)", precision: 10, scale: 2, nullable: false),
                    RefundedAmount = table.Column<decimal>(type: "numeric(10,2)", precision: 10, scale: 2, nullable: false),
                    PaymentStatus = table.Column<int>(type: "integer", nullable: false),
                    PaymentProvider = table.Column<string>(type: "character varying(30)", maxLength: 30, nullable: false),
                    PaymentReference = table.Column<string>(type: "character varying(200)", maxLength: 200, nullable: false),
                    RestaurantOrderId = table.Column<Guid>(type: "uuid", nullable: true),
                    SentToKitchenAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                    KitchenIssue = table.Column<string>(type: "character varying(300)", maxLength: 300, nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_Reservations", x => x.Id);
                    table.ForeignKey(
                        name: "FK_Reservations_Customers_CustomerId",
                        column: x => x.CustomerId,
                        principalTable: "Customers",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_Reservations_Tables_TableId",
                        column: x => x.TableId,
                        principalTable: "Tables",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_Reservations_Tenants_TenantId",
                        column: x => x.TenantId,
                        principalTable: "Tenants",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "ReservationItems",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    ReservationId = table.Column<Guid>(type: "uuid", nullable: false),
                    MenuItemId = table.Column<Guid>(type: "uuid", nullable: false),
                    MenuItemName = table.Column<string>(type: "character varying(120)", maxLength: 120, nullable: false),
                    UnitPrice = table.Column<decimal>(type: "numeric(10,2)", precision: 10, scale: 2, nullable: false),
                    Quantity = table.Column<int>(type: "integer", nullable: false),
                    Notes = table.Column<string>(type: "character varying(200)", maxLength: 200, nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_ReservationItems", x => x.Id);
                    table.ForeignKey(
                        name: "FK_ReservationItems_Reservations_ReservationId",
                        column: x => x.ReservationId,
                        principalTable: "Reservations",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "IX_RestaurantOrders_ReservationId",
                table: "RestaurantOrders",
                column: "ReservationId");

            migrationBuilder.CreateIndex(
                name: "IX_CustomerPointTransactions_CustomerId_RestaurantOrderId",
                table: "CustomerPointTransactions",
                columns: new[] { "CustomerId", "RestaurantOrderId" },
                unique: true,
                filter: "\"Type\" = 1");

            migrationBuilder.CreateIndex(
                name: "IX_CustomerPointTransactions_OrderItemId_Type",
                table: "CustomerPointTransactions",
                columns: new[] { "OrderItemId", "Type" },
                unique: true,
                filter: "\"OrderItemId\" IS NOT NULL");

            migrationBuilder.CreateIndex(
                name: "IX_ReservationItems_ReservationId",
                table: "ReservationItems",
                column: "ReservationId");

            migrationBuilder.CreateIndex(
                name: "IX_Reservations_CustomerId",
                table: "Reservations",
                column: "CustomerId");

            migrationBuilder.CreateIndex(
                name: "IX_Reservations_RestaurantOrderId",
                table: "Reservations",
                column: "RestaurantOrderId");

            migrationBuilder.CreateIndex(
                name: "IX_Reservations_TableId_StartsAt",
                table: "Reservations",
                columns: new[] { "TableId", "StartsAt" });

            migrationBuilder.CreateIndex(
                name: "IX_Reservations_TenantId_StartsAt",
                table: "Reservations",
                columns: new[] { "TenantId", "StartsAt" });
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "ReservationItems");

            migrationBuilder.DropTable(
                name: "Reservations");

            migrationBuilder.DropIndex(
                name: "IX_RestaurantOrders_ReservationId",
                table: "RestaurantOrders");

            migrationBuilder.DropIndex(
                name: "IX_CustomerPointTransactions_CustomerId_RestaurantOrderId",
                table: "CustomerPointTransactions");

            migrationBuilder.DropIndex(
                name: "IX_CustomerPointTransactions_OrderItemId_Type",
                table: "CustomerPointTransactions");

            migrationBuilder.DropColumn(
                name: "ReservationDeposit",
                table: "Tenants");

            migrationBuilder.DropColumn(
                name: "ReservationDurationMinutes",
                table: "Tenants");

            migrationBuilder.DropColumn(
                name: "ReservationFreeCancelHours",
                table: "Tenants");

            migrationBuilder.DropColumn(
                name: "ReservationKitchenLeadMinutes",
                table: "Tenants");

            migrationBuilder.DropColumn(
                name: "ReservationPrepayPercent",
                table: "Tenants");

            migrationBuilder.DropColumn(
                name: "ReservationsEnabled",
                table: "Tenants");

            migrationBuilder.DropColumn(
                name: "PrepaidAmount",
                table: "RestaurantOrders");

            migrationBuilder.DropColumn(
                name: "ReservationId",
                table: "RestaurantOrders");

            migrationBuilder.DropColumn(
                name: "RedeemedPoints",
                table: "OrderItems");

            migrationBuilder.DropColumn(
                name: "ServedAt",
                table: "OrderItems");

            migrationBuilder.DropColumn(
                name: "WasteReason",
                table: "OrderItems");

            migrationBuilder.DropColumn(
                name: "RewardPoints",
                table: "MenuItems");

            migrationBuilder.DropColumn(
                name: "OrderItemId",
                table: "CustomerPointTransactions");

            migrationBuilder.CreateIndex(
                name: "IX_CustomerPointTransactions_CustomerId_RestaurantOrderId_Type",
                table: "CustomerPointTransactions",
                columns: new[] { "CustomerId", "RestaurantOrderId", "Type" },
                unique: true,
                filter: "\"RestaurantOrderId\" IS NOT NULL");
        }
    }
}
