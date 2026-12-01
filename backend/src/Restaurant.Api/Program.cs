using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.IdentityModel.Tokens;
using Microsoft.OpenApi.Models;
using Restaurant.Api.Hubs;
using Restaurant.Api.Workers;
using Restaurant.Application.Features.Auth;
using Restaurant.Application.Features.Customers;
using Restaurant.Application.Features.Games;
using Restaurant.Application.Features.Ingredients.Commands;
using Restaurant.Application.Features.Ingredients.Queries;
using Restaurant.Application.Features.MenuCategories.Commands;
using Restaurant.Application.Features.MenuCategories.Queries;
using Restaurant.Application.Features.MenuItems.Commands;
using Restaurant.Application.Features.MenuItems.Queries;
using Restaurant.Application.Features.Orders.Commands;
using Restaurant.Application.Features.Payments;
using Restaurant.Application.Features.Reports;
using Restaurant.Application.Features.Reservations;
using Restaurant.Application.Features.Restaurants;
using Restaurant.Application.Features.Tables.Commands;
using Restaurant.Application.Features.Tables.Queries;
using Restaurant.Domain.Entities;
using Restaurant.Infrastructure.Features.Games;
using Restaurant.Infrastructure.Features.Ingredients;
using Restaurant.Infrastructure.Features.MenuCategories;
using Restaurant.Infrastructure.Features.MenuItems;
using Restaurant.Infrastructure.Features.Orders;
using Restaurant.Infrastructure.Features.Payments;
using Restaurant.Infrastructure.Features.Reports;
using Restaurant.Infrastructure.Features.Reservations;
using Restaurant.Infrastructure.Features.Tables;
using Restaurant.Infrastructure.Identity;
using Restaurant.Infrastructure.Persistence;
using System.Text;
using System.Threading.RateLimiting;
var builder = WebApplication.CreateBuilder(args);

var connectionString =
    builder.Configuration.GetConnectionString("DefaultConnection");

builder.Services.AddDbContext<RestaurantDbContext>(options =>
    options.UseNpgsql(connectionString));

builder.Services
    .AddIdentityCore<ApplicationUser>()
    .AddRoles<IdentityRole<Guid>>()
    .AddEntityFrameworkStores<RestaurantDbContext>()
    .AddSignInManager();

var jwt = builder.Configuration.GetSection("Jwt");
var signingKey = jwt["Key"]
    ?? throw new InvalidOperationException("JWT signing key is missing.");

builder.Services
    .AddAuthentication(JwtBearerDefaults.AuthenticationScheme)
    .AddJwtBearer(options =>
    {
        options.TokenValidationParameters = new TokenValidationParameters
        {
            ValidateIssuer = true,
            ValidIssuer = jwt["Issuer"],
            ValidateAudience = true,
            ValidAudience = jwt["Audience"],
            ValidateLifetime = true,
            ValidateIssuerSigningKey = true,
            IssuerSigningKey = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(signingKey)),
            ClockSkew = TimeSpan.FromSeconds(30)
        };
        options.Events = new JwtBearerEvents
        {
            OnMessageReceived = context =>
            {
                var accessToken = context.Request.Query["access_token"];
                if (!string.IsNullOrEmpty(accessToken)
                    && context.HttpContext.Request.Path.StartsWithSegments("/hubs"))
                {
                    context.Token = accessToken;
                }
                return Task.CompletedTask;
            }
        };
    });

builder.Services.AddScoped<IAuthService, AuthService>();
builder.Services.AddScoped<IRestaurantAccountService, RestaurantAccountService>();

builder.Services.AddCors(options =>
{
    options.AddPolicy("WebClient", policy =>
        policy.WithOrigins("http://localhost:5173", "http://127.0.0.1:5173")
            .AllowAnyHeader()
            .AllowAnyMethod()
            .AllowCredentials());

});

// Şifrə yoxlamaq (brute force) üçün saysız cəhdin qarşısı: hər IP üçün dəqiqədə məhdud sorğu.
// Qeydiyyat/qonaq girişi daha genişdir — restoranın Wi-Fi-ında bütün qonaqlar eyni IP ilə görünür.
builder.Services.AddRateLimiter(options =>
{
    static Func<HttpContext, RateLimitPartition<string>> PerMinute(int limit) => context =>
        RateLimitPartition.GetFixedWindowLimiter(
            context.Connection.RemoteIpAddress?.ToString() ?? "unknown",
            _ => new FixedWindowRateLimiterOptions { PermitLimit = limit, Window = TimeSpan.FromMinutes(1) });

    options.AddPolicy("login", PerMinute(20));
    options.AddPolicy("register", PerMinute(60));
    // Yeni restoran hər gün yaranmır: bir ünvandan saatda məhdud.
    options.AddPolicy("signup", context => RateLimitPartition.GetFixedWindowLimiter(
        context.Connection.RemoteIpAddress?.ToString() ?? "unknown",
        _ => new FixedWindowRateLimiterOptions { PermitLimit = 10, Window = TimeSpan.FromHours(1) }));
    options.OnRejected = async (context, cancellationToken) =>
    {
        context.HttpContext.Response.StatusCode = StatusCodes.Status429TooManyRequests;
        await context.HttpContext.Response.WriteAsJsonAsync(
            new { message = "Çox cəhd oldu. Bir dəqiqə gözlə və yenidən yoxla." }, cancellationToken);
    };
});

builder.Services.AddControllers();
builder.Services.AddSignalR();
builder.Services.AddEndpointsApiExplorer();
builder.Services.AddSwaggerGen(options =>
{
    options.AddSecurityDefinition("Bearer", new OpenApiSecurityScheme
    {
        Name = "Authorization",
        Type = SecuritySchemeType.Http,
        Scheme = "bearer",
        BearerFormat = "JWT",
        In = ParameterLocation.Header,
        Description = "JWT token daxil et."
    });

    options.AddSecurityRequirement(new OpenApiSecurityRequirement
    {
        {
            new OpenApiSecurityScheme
            {
                Reference = new OpenApiReference
                {
                    Type = ReferenceType.SecurityScheme,
                    Id = "Bearer"
                }
            },
            Array.Empty<string>()
        }
    });
});

builder.Services.AddAuthorization(options =>
{
    // İşçi endpoint-ləri ([Authorize]) yalnız restorana bağlı tokenlə açılır — müştəri tokenində tenant_id yoxdur.
    options.DefaultPolicy = new AuthorizationPolicyBuilder(JwtBearerDefaults.AuthenticationScheme)
        .RequireAuthenticatedUser()
        .RequireClaim("tenant_id")
        .Build();
    // Müştəri endpoint-ləri [Authorize(Policy = "Customer")] ilə qorunur.
    options.AddPolicy("Customer", policy => policy
        .AddAuthenticationSchemes(JwtBearerDefaults.AuthenticationScheme)
        .RequireAuthenticatedUser()
        .RequireRole(CustomerAuthService.CustomerRole));
});

builder.Services.AddScoped<ITableQueryService, TableQueryService>();
builder.Services.AddScoped<ITableCommandService, TableCommandService>();
builder.Services.AddScoped<IMenuItemQueryService, MenuItemQueryService>();
builder.Services.AddScoped<IMenuItemCommandService, MenuItemCommandService>();
builder.Services.AddScoped<IMenuCategoryQueryService, MenuCategoryQueryService>();
builder.Services.AddScoped<IMenuCategoryCommandService, MenuCategoryCommandService>();
builder.Services.AddScoped<
    IRestaurantOrderCommandService,
    RestaurantOrderCommandService>();
builder.Services.AddScoped<IIngredientCommandService, IngredientCommandService>();
builder.Services.AddScoped<IIngredientQueryService, IngredientQueryService>();
builder.Services.AddScoped<IRevenueReportService, RevenueReportService>();
// Ödəniş hələlik saxtadır; Stripe gələndə yalnız bu sətir dəyişəcək.
builder.Services.AddSingleton<IPaymentProvider, FakePaymentProvider>();
builder.Services.AddScoped<IReservationService, ReservationService>();
builder.Services.AddHostedService<ReservationWorker>();
builder.Services.AddScoped<IGameService, GameService>();
builder.Services.AddScoped<ICustomerAuthService, CustomerAuthService>();
builder.Services.AddScoped<IPasswordHasher<Customer>, PasswordHasher<Customer>>();
var app = builder.Build();

if (app.Environment.IsDevelopment())
{
    await SeedDevelopmentDataAsync(app);
    app.UseSwagger();
    app.UseSwaggerUI();
}

if (!app.Environment.IsDevelopment())
{
    app.UseHttpsRedirection();
}
app.UseCors("WebClient");
app.UseAuthentication();
app.UseAuthorization();
app.UseRateLimiter();
app.MapControllers();
app.MapHub<OrdersHub>("/hubs/orders");

app.Run();

static async Task SeedDevelopmentDataAsync(WebApplication app)
{
    await using var scope = app.Services.CreateAsyncScope();
    var services = scope.ServiceProvider;
    var configuration = services.GetRequiredService<IConfiguration>();
    var dbContext = services.GetRequiredService<RestaurantDbContext>();
    var userManager = services.GetRequiredService<UserManager<ApplicationUser>>();
    var roleManager = services.GetRequiredService<RoleManager<IdentityRole<Guid>>>();

    const string adminRole = "Admin";
    if (!await roleManager.RoleExistsAsync(adminRole))
    {
        var roleResult = await roleManager.CreateAsync(new IdentityRole<Guid>(adminRole));
        if (!roleResult.Succeeded)
        {
            throw new InvalidOperationException(
                $"Could not create the development Admin role: {string.Join(", ", roleResult.Errors.Select(e => e.Description))}");
        }
    }
    const string kitchenRole = "Kitchen";
    if (!await roleManager.RoleExistsAsync(kitchenRole))
    {
        var roleResult = await roleManager.CreateAsync(new IdentityRole<Guid>(kitchenRole));
        if (!roleResult.Succeeded)
            throw new InvalidOperationException(
                $"Could not create the development Kitchen role: {string.Join(", ", roleResult.Errors.Select(e => e.Description))}");
    }

    const string waiterRole = "Waiter";
    if (!await roleManager.RoleExistsAsync(waiterRole))
    {
        var roleResult = await roleManager.CreateAsync(new IdentityRole<Guid>(waiterRole));
        if (!roleResult.Succeeded)
            throw new InvalidOperationException(
                $"Could not create the development Waiter role: {string.Join(", ", roleResult.Errors.Select(e => e.Description))}");
    }

    var tenantCode = configuration["DevelopmentSeed:RestaurantCode"] ?? "DEMO";
    var restaurantName = configuration["DevelopmentSeed:RestaurantName"] ?? "Demo Restaurant";
    var email = configuration["DevelopmentSeed:AdminEmail"] ?? "admin@demo.com";
    var password = configuration["DevelopmentSeed:AdminPassword"];
    if (string.IsNullOrWhiteSpace(password))
    {
        throw new InvalidOperationException("DevelopmentSeed:AdminPassword must be set in Development configuration.");
    }

    var tenant = await dbContext.Tenants.SingleOrDefaultAsync(t => t.RestaurantCode == tenantCode);
    if (tenant is null)
    {
        tenant = new Restaurant.Domain.Entities.Tenant(restaurantName, tenantCode, "Demo Admin", email);
        dbContext.Tenants.Add(tenant);
        await dbContext.SaveChangesAsync();
    }

    var normalizedEmail = userManager.NormalizeEmail(email);
    var user = await userManager.Users.SingleOrDefaultAsync(u =>
        u.TenantId == tenant.Id && u.NormalizedEmail == normalizedEmail);
    if (user is null)
    {
        user = new ApplicationUser
        {
            UserName = email,
            Email = email,
            EmailConfirmed = true,
            FullName = "Demo Admin",
            TenantId = tenant.Id,
            IsActive = true
        };

        var userResult = await userManager.CreateAsync(user, password);
        if (!userResult.Succeeded)
        {
            throw new InvalidOperationException(
                $"Could not create the development admin user: {string.Join(", ", userResult.Errors.Select(e => e.Description))}");
        }
    }

    if (!await userManager.IsInRoleAsync(user, adminRole))
    {
        var assignmentResult = await userManager.AddToRoleAsync(user, adminRole);
        if (!assignmentResult.Succeeded)
        {
            throw new InvalidOperationException(
                $"Could not assign the development Admin role: {string.Join(", ", assignmentResult.Errors.Select(e => e.Description))}");
        }
    }
}
