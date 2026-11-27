/* Tebex Headless API client. Public token only — calls run in the browser. */
(function () {
  const API = "https://headless.tebex.io/api";

  class TebexError extends Error {
    constructor(message, status) {
      super(message);
      this.name = "TebexError";
      this.status = status;
    }
  }

  function errorMessage(body, status) {
    if (!body) return `Tebex request failed (${status})`;
    if (typeof body === "string") return body;
    const parts = [body.title, body.detail, body.message, body.error].filter(
      (part) => typeof part === "string" && part.trim()
    );
    if (body.errors && typeof body.errors === "object") {
      for (const value of Object.values(body.errors)) {
        if (Array.isArray(value)) parts.push(value.join(" "));
        else if (typeof value === "string") parts.push(value);
      }
    }
    return parts[0] || `Tebex request failed (${status})`;
  }

  async function request(path, options = {}) {
    const response = await fetch(`${API}${path}`, {
      method: options.method || "GET",
      headers: {
        Accept: "application/json",
        ...(options.body ? { "Content-Type": "application/json" } : {}),
      },
      body: options.body ? JSON.stringify(options.body) : undefined,
    });

    const text = await response.text();
    let body = null;
    if (text) {
      try {
        body = JSON.parse(text);
      } catch {
        body = { message: text };
      }
    }

    if (!response.ok) {
      throw new TebexError(errorMessage(body, response.status), response.status);
    }

    if (body && Object.prototype.hasOwnProperty.call(body, "data")) return body.data;
    return body;
  }

  function tokenPath(token) {
    return `/accounts/${encodeURIComponent(token)}`;
  }

  window.TebexStore = {
    webstore(token) {
      return request(`${tokenPath(token)}/`);
    },
    categories(token) {
      return request(`${tokenPath(token)}/categories?includePackages=1`);
    },
    pages(token) {
      return request(`${tokenPath(token)}/pages`);
    },
    createBasket(token, payload) {
      return request(`${tokenPath(token)}/baskets`, { method: "POST", body: payload });
    },
    getBasket(token, ident) {
      return request(`${tokenPath(token)}/baskets/${encodeURIComponent(ident)}`);
    },
    addPackage(ident, payload) {
      return request(`/baskets/${encodeURIComponent(ident)}/packages`, {
        method: "POST",
        body: payload,
      });
    },
    removePackage(ident, packageId) {
      return request(`/baskets/${encodeURIComponent(ident)}/packages/remove`, {
        method: "POST",
        body: { package_id: packageId },
      });
    },
    updateQuantity(ident, packageId, quantity) {
      return request(
        `/baskets/${encodeURIComponent(ident)}/packages/${encodeURIComponent(packageId)}`,
        { method: "PUT", body: { quantity } }
      );
    },
    applyCoupon(token, ident, couponCode) {
      return request(`${tokenPath(token)}/baskets/${encodeURIComponent(ident)}/coupons`, {
        method: "POST",
        body: { coupon_code: couponCode },
      });
    },
    removeCoupon(token, ident, couponCode) {
      return request(`${tokenPath(token)}/baskets/${encodeURIComponent(ident)}/coupons/remove`, {
        method: "POST",
        body: { coupon_code: couponCode },
      });
    },
    async authLinks(token, ident, returnUrl) {
      const body = await request(
        `${tokenPath(token)}/baskets/${encodeURIComponent(ident)}/auth?returnUrl=${encodeURIComponent(returnUrl)}`
      );
      const list = Array.isArray(body)
        ? body
        : body && typeof body.url === "string"
          ? [body]
          : Array.isArray(body?.data)
            ? body.data
            : [];
      return list.filter((item) => item && typeof item.url === "string" && item.url);
    },
  };
})();
