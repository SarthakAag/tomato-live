
import swaggerJsdoc from "swagger-jsdoc";

const options: swaggerJsdoc.Options = {
  definition: {
    openapi: "3.0.3",

    info: {
      title: "Tomato Live API",
      version: "1.0.0",
      description:
        "Food delivery backend API featuring authentication, order management, restaurant operations, payment processing, rider dispatch, real-time tracking and AI-powered customer support."
    },

servers: [
  {
    url: "https://tomato-live-oowh.onrender.com",
    description: "Production - Render"
  },
  {
    url: "http://localhost:3000",
    description: "Local development"
  }
],

    tags: [
      { name: "Authentication", description: "Customer authentication and profile" },
      { name: "Orders", description: "Customer order management" },
      { name: "Menu", description: "Restaurant menu operations" },
      { name: "Restaurants", description: "Restaurant order management" },
      { name: "Payments", description: "Payment webhook integration" },
      { name: "Riders", description: "Rider location, offers and delivery" },
      { name: "Tracking", description: "Real-time order tracking using SSE" },
      { name: "AI Support", description: "AI-powered customer assistance" },
      { name: "Health", description: "Application health and readiness" }
    ],

    components: {
      securitySchemes: {
        bearerAuth: {
          type: "http",
          scheme: "bearer",
          bearerFormat: "JWT",
          description: "Enter your JWT access token."
        }
      },

      schemas: {
        ErrorResponse: {
          type: "object",
          properties: {
            success: { type: "boolean", example: false },
            error: { type: "string", example: "Validation failed" },
            details: {
              description: "Additional validation or error information"
            }
          }
        },

        RegisterRequest: {
          type: "object",
          required: ["name", "email", "password"],
          properties: {
            name: {
              type: "string",
              minLength: 2,
              maxLength: 100,
              example: "John Doe"
            },
            email: {
              type: "string",
              format: "email",
              example: "john@example.com"
            },
            password: {
              type: "string",
              minLength: 8,
              maxLength: 128,
              example: "SecurePass123"
            },
            phone: {
              type: "string",
              minLength: 10,
              maxLength: 15,
              example: "9876543210"
            }
          }
        },

        LoginRequest: {
          type: "object",
          required: ["email", "password"],
          properties: {
            email: {
              type: "string",
              format: "email",
              example: "john@example.com"
            },
            password: {
              type: "string",
              minLength: 1,
              maxLength: 128,
              example: "SecurePass123"
            }
          }
        },

        CreateOrderRequest: {
          type: "object",
          required: ["deliveryLat", "deliveryLng", "items"],
          properties: {
            deliveryLat: {
              type: "number",
              minimum: -90,
              maximum: 90,
              example: 13.0827
            },
            deliveryLng: {
              type: "number",
              minimum: -180,
              maximum: 180,
              example: 80.2707
            },
            items: {
              type: "array",
              minItems: 1,
              maxItems: 50,
              items: {
                type: "object",
                required: ["menuItemId", "quantity"],
                properties: {
                  menuItemId: {
                    type: "string",
                    format: "uuid"
                  },
                  quantity: {
                    type: "integer",
                    minimum: 1,
                    maximum: 20,
                    example: 2
                  }
                }
              }
            }
          }
        },

        RestaurantOrderStatusRequest: {
          type: "object",
          required: ["status"],
          properties: {
            status: {
              type: "string",
              enum: ["ACCEPTED", "READY", "CANCELLED"],
              example: "ACCEPTED"
            }
          }
        },

        RiderLocationRequest: {
          type: "object",
          required: ["lat", "lng"],
          properties: {
            lat: {
              type: "number",
              minimum: -90,
              maximum: 90,
              example: 13.0827
            },
            lng: {
              type: "number",
              minimum: -180,
              maximum: 180,
              example: 80.2707
            }
          }
        },

        RiderOrderStatusRequest: {
          type: "object",
          required: ["status"],
          properties: {
            status: {
              type: "string",
              enum: ["PICKED_UP", "DELIVERED"],
              example: "PICKED_UP"
            }
          }
        },

        SupportRequest: {
          type: "object",
          required: ["orderId", "question"],
          properties: {
            orderId: {
              type: "string",
              format: "uuid"
            },
            question: {
              type: "string",
              minLength: 3,
              maxLength: 1000,
              example: "What is the current status of my order?"
            }
          }
        },

        PaymentWebhookRequest: {
          type: "object",
          required: ["id", "type", "data"],
          properties: {
            id: {
              type: "string",
              example: "evt_payment_001"
            },
            type: {
              type: "string",
              enum: ["payment.succeeded"],
              example: "payment.succeeded"
            },
            data: {
              type: "object",
              required: ["order_id", "amount"],
              properties: {
                order_id: {
                  type: "string",
                  format: "uuid"
                },
                amount: {
                  oneOf: [
                    { type: "number" },
                    { type: "string" }
                  ],
                  example: 499
                }
              }
            }
          }
        },

        GenericSuccess: {
          type: "object",
          properties: {
            success: {
              type: "boolean",
              example: true
            },
            message: {
              type: "string"
            }
          },
          additionalProperties: true
        }
      }
    },

    paths: {
      // AUTHENTICATION

      "/api/auth/register": {
        post: {
          tags: ["Authentication"],
          summary: "Register a customer",
          description: "Creates a new customer account.",
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  $ref: "#/components/schemas/RegisterRequest"
                }
              }
            }
          },
          responses: {
            "201": {
              description: "Customer registered successfully"
            },
            "400": {
              description: "Validation failed"
            },
            "409": {
              description: "Account conflict"
            },
            "500": {
              description: "Registration failed"
            }
          }
        }
      },

      "/api/auth/login": {
        post: {
          tags: ["Authentication"],
          summary: "Login",
          description: "Authenticates a user and returns authentication information.",
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  $ref: "#/components/schemas/LoginRequest"
                }
              }
            }
          },
          responses: {
            "200": {
              description: "Login successful"
            },
            "400": {
              description: "Validation failed"
            },
            "401": {
              description: "Authentication failed"
            },
            "500": {
              description: "Login failed"
            }
          }
        }
      },

      "/api/auth/me": {
        get: {
          tags: ["Authentication"],
          summary: "Get authenticated user",
          security: [{ bearerAuth: [] }],
          responses: {
            "200": {
              description: "Authenticated user details"
            },
            "401": {
              description: "Authentication required"
            }
          }
        }
      },

      // ORDERS

      "/api/orders": {
        post: {
          tags: ["Orders"],
          summary: "Create an order",
          description:
            "Creates an order for the authenticated customer. Requires an Idempotency-Key between 8 and 128 characters. Repeated requests with the same key can return the existing order.",
          security: [{ bearerAuth: [] }],
          parameters: [
            {
              name: "Idempotency-Key",
              in: "header",
              required: true,
              schema: {
                type: "string",
                minLength: 8,
                maxLength: 128
              },
              example: "order-request-12345"
            }
          ],
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  $ref: "#/components/schemas/CreateOrderRequest"
                }
              }
            }
          },
          responses: {
            "201": {
              description: "Order created successfully"
            },
            "200": {
              description: "Existing order returned through idempotency"
            },
            "400": {
              description: "Invalid request or idempotency key"
            },
            "401": {
              description: "Authentication required"
            },
            "403": {
              description: "Customer role required"
            },
            "500": {
              description: "Unable to create order"
            }
          }
        }
      },

      "/api/orders/{id}": {
        get: {
          tags: ["Orders"],
          summary: "Get customer order",
          security: [{ bearerAuth: [] }],
          parameters: [
            {
              name: "id",
              in: "path",
              required: true,
              schema: {
                type: "string",
                format: "uuid"
              }
            }
          ],
          responses: {
            "200": {
              description: "Order retrieved successfully"
            },
            "400": {
              description: "Invalid order ID"
            },
            "401": {
              description: "Authentication required"
            },
            "404": {
              description: "Order not found"
            },
            "500": {
              description: "Unable to retrieve order"
            }
          }
        }
      },

      // MENU

      "/api/menu/{restaurantId}": {
        get: {
          tags: ["Menu"],
          summary: "Get restaurant menu",
          parameters: [
            {
              name: "restaurantId",
              in: "path",
              required: true,
              schema: {
                type: "string"
              }
            }
          ],
          responses: {
            "200": {
              description: "Restaurant menu retrieved successfully"
            },
            "400": {
              description: "Invalid restaurant ID"
            },
            "404": {
              description: "Restaurant not found"
            },
            "500": {
              description: "Unable to retrieve restaurant menu"
            }
          }
        }
      },

      // RESTAURANTS

      "/api/restaurants/orders": {
        get: {
          tags: ["Restaurants"],
          summary: "Get restaurant orders",
          description: "Requires an authenticated RESTAURANT account.",
          security: [{ bearerAuth: [] }],
          parameters: [
            {
              name: "status",
              in: "query",
              required: false,
              schema: {
                type: "string",
                description: "Order status filter"
              },
              example: "PLACED"
            }
          ],
          responses: {
            "200": {
              description: "Restaurant orders retrieved"
            },
            "400": {
              description: "Invalid order status"
            },
            "401": {
              description: "Authentication required"
            },
            "403": {
              description: "Restaurant role required"
            },
            "500": {
              description: "Unable to retrieve restaurant orders"
            }
          }
        }
      },

      "/api/restaurants/orders/{orderId}/status": {
        post: {
          tags: ["Restaurants"],
          summary: "Update restaurant order status",
          description:
            "Allowed status transitions include PLACED to ACCEPTED or CANCELLED, and ACCEPTED to READY or CANCELLED.",
          security: [{ bearerAuth: [] }],
          parameters: [
            {
              name: "orderId",
              in: "path",
              required: true,
              schema: {
                type: "string",
                format: "uuid"
              }
            }
          ],
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  $ref: "#/components/schemas/RestaurantOrderStatusRequest"
                }
              }
            }
          },
          responses: {
            "200": {
              description: "Order status updated"
            },
            "400": {
              description: "Invalid order ID or status"
            },
            "401": {
              description: "Authentication required"
            },
            "403": {
              description: "Restaurant role required"
            },
            "500": {
              description: "Unable to update order status"
            }
          }
        }
      },

      // PAYMENTS

      "/api/payments/webhook": {
        post: {
          tags: ["Payments"],
          summary: "Payment provider webhook",
          description:
            "Processes payment.succeeded events. Requires an X-Signature header in the format t=timestamp,v1=hex_signature. The HMAC-SHA256 signature is generated over timestamp + '.' + raw request body using the configured webhook secret. Signatures older than five minutes are rejected.",
          parameters: [
            {
              name: "X-Signature",
              in: "header",
              required: true,
              schema: {
                type: "string"
              },
              example: "t=1700000000,v1=abcdef123456"
            }
          ],
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  $ref: "#/components/schemas/PaymentWebhookRequest"
                }
              }
            }
          },
          responses: {
            "200": {
              description: "Payment confirmed or duplicate webhook acknowledged"
            },
            "400": {
              description: "Invalid webhook payload, signature header or amount"
            },
            "401": {
              description: "Invalid or expired webhook signature"
            },
            "404": {
              description: "Payment not found"
            },
            "409": {
              description: "Payment already refunded"
            },
            "500": {
              description: "Webhook configuration or processing error"
            }
          }
        }
      },

      // RIDERS

      "/api/riders/location": {
        post: {
          tags: ["Riders"],
          summary: "Update rider location",
          security: [{ bearerAuth: [] }],
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  $ref: "#/components/schemas/RiderLocationRequest"
                }
              }
            }
          },
          responses: {
            "200": {
              description: "Rider location updated"
            },
            "400": {
              description: "Invalid coordinates"
            },
            "401": {
              description: "Authentication required"
            },
            "403": {
              description: "Rider role required"
            }
          }
        }
      },

      "/api/riders/{id}/offers": {
        get: {
          tags: ["Riders"],
          summary: "Get pending rider offers",
          security: [{ bearerAuth: [] }],
          parameters: [
            {
              name: "id",
              in: "path",
              required: true,
              schema: {
                type: "string"
              }
            }
          ],
          responses: {
            "200": {
              description: "Pending rider offers retrieved"
            },
            "400": {
              description: "Invalid rider ID"
            },
            "401": {
              description: "Authentication required"
            },
            "403": {
              description: "Rider role required"
            }
          }
        }
      },

      "/api/riders/{id}/offers/{offerId}/accept": {
        post: {
          tags: ["Riders"],
          summary: "Accept a rider offer",
          security: [{ bearerAuth: [] }],
          parameters: [
            {
              name: "id",
              in: "path",
              required: true,
              schema: { type: "string" }
            },
            {
              name: "offerId",
              in: "path",
              required: true,
              schema: { type: "string" }
            }
          ],
          responses: {
            "200": {
              description: "Rider offer accepted"
            },
            "400": {
              description: "Invalid rider or offer ID"
            },
            "401": {
              description: "Authentication required"
            },
            "403": {
              description: "Rider role required"
            }
          }
        }
      },

      "/api/riders/{id}/orders/{orderId}/status": {
        post: {
          tags: ["Riders"],
          summary: "Update assigned order delivery status",
          description:
            "Riders can update an assigned order to PICKED_UP or DELIVERED.",
          security: [{ bearerAuth: [] }],
          parameters: [
            {
              name: "id",
              in: "path",
              required: true,
              schema: { type: "string" }
            },
            {
              name: "orderId",
              in: "path",
              required: true,
              schema: {
                type: "string",
                format: "uuid"
              }
            }
          ],
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  $ref: "#/components/schemas/RiderOrderStatusRequest"
                }
              }
            }
          },
          responses: {
            "200": {
              description: "Delivery status updated"
            },
            "400": {
              description: "Invalid rider, order or status"
            },
            "401": {
              description: "Authentication required"
            },
            "403": {
              description: "Rider role required"
            }
          }
        }
      },

      // TRACKING

      "/api/orders/{id}/track": {
        get: {
          tags: ["Tracking"],
          summary: "Subscribe to live order tracking",
          description:
            "Opens a Server-Sent Events connection. The initial snapshot is sent as a tracking event. Subsequent events are streamed as they occur. Heartbeat comments are sent every 15 seconds. Requires customer authentication and ownership of the order.",
          security: [{ bearerAuth: [] }],
          parameters: [
            {
              name: "id",
              in: "path",
              required: true,
              schema: {
                type: "string",
                format: "uuid"
              }
            }
          ],
          responses: {
            "200": {
              description: "Live tracking event stream",
              content: {
                "text/event-stream": {
                  schema: {
                    type: "string",
                    description: "Server-Sent Events stream"
                  }
                }
              }
            },
            "400": {
              description: "Invalid order ID"
            },
            "401": {
              description: "Authentication required"
            },
            "403": {
              description: "Customer role required"
            },
            "404": {
              description: "Order not found"
            },
            "500": {
              description: "Unable to start order tracking"
            }
          }
        }
      },

      // AI SUPPORT

      "/api/support/ask": {
        post: {
          tags: ["AI Support"],
          summary: "Ask AI customer support",
          description:
            "Answers customer questions using verified order context. The endpoint does not modify or cancel orders.",
          security: [{ bearerAuth: [] }],
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  $ref: "#/components/schemas/SupportRequest"
                }
              }
            }
          },
          responses: {
            "200": {
              description: "AI support response generated"
            },
            "400": {
              description: "Invalid order ID or question"
            },
            "401": {
              description: "Authentication required"
            },
            "403": {
              description: "Customer role required"
            },
            "404": {
              description: "Order not found or access denied"
            },
            "503": {
              description: "AI support temporarily unavailable"
            },
            "504": {
              description: "AI support request timed out"
            }
          }
        }
      },

      // HEALTH

      "/health": {
        get: {
          tags: ["Health"],
          summary: "API liveness check",
          responses: {
            "200": {
              description: "API is running"
            }
          }
        }
      },

      "/ready": {
        get: {
          tags: ["Health"],
          summary: "API readiness check",
          description:
            "Checks PostgreSQL and Redis connectivity.",
          responses: {
            "200": {
              description: "Database and Redis are available"
            },
            "503": {
              description: "One or more dependencies are unavailable"
            }
          }
        }
      }
    }
  },

  apis: []
};

const swaggerSpec = swaggerJsdoc(options);

export default swaggerSpec;
