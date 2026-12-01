using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Restaurant.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddCustomerPoints : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            // Mövcud restoranlarda da bal sistemi açıq başlayır: hər hesab üçün +5 bal.
            migrationBuilder.AddColumn<bool>(
                name: "PointsEnabled",
                table: "Tenants",
                type: "boolean",
                nullable: false,
                defaultValue: true);

            migrationBuilder.AddColumn<int>(
                name: "PointsPerOrder",
                table: "Tenants",
                type: "integer",
                nullable: false,
                defaultValue: 5);

            migrationBuilder.CreateTable(
                name: "CustomerPointTransactions",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    CustomerId = table.Column<Guid>(type: "uuid", nullable: false),
                    TenantId = table.Column<Guid>(type: "uuid", nullable: false),
                    RestaurantOrderId = table.Column<Guid>(type: "uuid", nullable: true),
                    Type = table.Column<int>(type: "integer", nullable: false),
                    Points = table.Column<int>(type: "integer", nullable: false),
                    CreatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_CustomerPointTransactions", x => x.Id);
                    table.ForeignKey(
                        name: "FK_CustomerPointTransactions_Customers_CustomerId",
                        column: x => x.CustomerId,
                        principalTable: "Customers",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "FK_CustomerPointTransactions_Tenants_TenantId",
                        column: x => x.TenantId,
                        principalTable: "Tenants",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateIndex(
                name: "IX_CustomerPointTransactions_CustomerId_RestaurantOrderId_Type",
                table: "CustomerPointTransactions",
                columns: new[] { "CustomerId", "RestaurantOrderId", "Type" },
                unique: true,
                filter: "\"RestaurantOrderId\" IS NOT NULL");

            migrationBuilder.CreateIndex(
                name: "IX_CustomerPointTransactions_CustomerId_TenantId",
                table: "CustomerPointTransactions",
                columns: new[] { "CustomerId", "TenantId" });

            migrationBuilder.CreateIndex(
                name: "IX_CustomerPointTransactions_TenantId",
                table: "CustomerPointTransactions",
                column: "TenantId");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "CustomerPointTransactions");

            migrationBuilder.DropColumn(
                name: "PointsEnabled",
                table: "Tenants");

            migrationBuilder.DropColumn(
                name: "PointsPerOrder",
                table: "Tenants");
        }
    }
}
