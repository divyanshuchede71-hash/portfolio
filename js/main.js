(function () {
  "use strict";

  var reduceMotion =
    window.matchMedia &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* ---------------------------------------------
     Footer year
     --------------------------------------------- */
  var yearEl = document.getElementById("year");
  if (yearEl) {
    yearEl.textContent = String(new Date().getFullYear());
  }

  /* ---------------------------------------------
     Mobile navigation
     --------------------------------------------- */
  var header = document.querySelector(".site-header");
  var navToggle = document.querySelector(".nav-toggle");
  var navLinks = document.getElementById("primary-nav");

  if (header && navToggle && navLinks) {
    var closeNav = function () {
      navLinks.classList.remove("is-open");
      navToggle.setAttribute("aria-expanded", "false");
      navToggle.setAttribute("aria-label", "Open navigation menu");
    };

    var openNav = function () {
      navLinks.classList.add("is-open");
      navToggle.setAttribute("aria-expanded", "true");
      navToggle.setAttribute("aria-label", "Close navigation menu");
    };

    navToggle.addEventListener("click", function () {
      if (navLinks.classList.contains("is-open")) {
        closeNav();
      } else {
        openNav();
      }
    });

    navLinks.querySelectorAll("a").forEach(function (link) {
      link.addEventListener("click", closeNav);
    });

    document.addEventListener("keydown", function (event) {
      if (event.key === "Escape" && navLinks.classList.contains("is-open")) {
        closeNav();
        navToggle.focus();
      }
    });

    document.addEventListener("click", function (event) {
      if (
        navLinks.classList.contains("is-open") &&
        !header.contains(event.target)
      ) {
        closeNav();
      }
    });

    window.addEventListener("resize", function () {
      if (window.innerWidth > 820) {
        closeNav();
      }
    });
  }

  /* ---------------------------------------------
     Home page typewriter
     --------------------------------------------- */
  var typedEl = document.getElementById("typed-text");
  if (typedEl) {
    var phrases = [
      "CSE Student (4th Semester)",
      "Python Developer",
      "Web Developer",
      "DSA Problem Solver",
      "Research Assistant",
      "Hackathon Participant"
    ];

    if (reduceMotion) {
      typedEl.textContent = phrases[0];
    } else {
      var phraseIndex = 0;
      var charIndex = 0;
      var deleting = false;
      typedEl.textContent = "";

      var tick = function () {
        var current = phrases[phraseIndex];

        if (!deleting) {
          charIndex += 1;
          typedEl.textContent = current.slice(0, charIndex);
          if (charIndex === current.length) {
            deleting = true;
            window.setTimeout(tick, 1700);
            return;
          }
          window.setTimeout(tick, 65);
          return;
        }

        charIndex -= 1;
        typedEl.textContent = current.slice(0, charIndex);
        if (charIndex === 0) {
          deleting = false;
          phraseIndex = (phraseIndex + 1) % phrases.length;
          window.setTimeout(tick, 320);
          return;
        }
        window.setTimeout(tick, 32);
      };

      tick();
    }
  }

  /* ---------------------------------------------
     Scroll reveal
     --------------------------------------------- */
  var revealEls = Array.prototype.slice.call(
    document.querySelectorAll("[data-reveal]")
  );

  if (revealEls.length) {
    if ("IntersectionObserver" in window && !reduceMotion) {
      document.documentElement.classList.add("reveal-init");

      var observer = new IntersectionObserver(
        function (entries, obs) {
          entries.forEach(function (entry) {
            if (entry.isIntersecting) {
              entry.target.classList.add("is-visible");
              obs.unobserve(entry.target);
            }
          });
        },
        { threshold: 0.08, rootMargin: "0px 0px -36px 0px" }
      );

      revealEls.forEach(function (el) {
        observer.observe(el);
      });
    } else {
      revealEls.forEach(function (el) {
        el.classList.add("is-visible");
      });
    }
  }

  /* ---------------------------------------------
     Scroll progress + back to top
     --------------------------------------------- */
  var progressBar = document.createElement("div");
  progressBar.className = "scroll-progress";
  progressBar.setAttribute("aria-hidden", "true");
  document.body.appendChild(progressBar);

  var topButton = document.createElement("button");
  topButton.type = "button";
  topButton.className = "back-to-top";
  topButton.setAttribute("aria-label", "Back to top");
  var arrow = document.createElement("span");
  arrow.setAttribute("aria-hidden", "true");
  arrow.textContent = "↑";
  topButton.appendChild(arrow);
  document.body.appendChild(topButton);

  topButton.addEventListener("click", function () {
    window.scrollTo({ top: 0, behavior: reduceMotion ? "auto" : "smooth" });
  });

  var scrollTicking = false;

  var updateScrollUi = function () {
    var doc = document.documentElement;
    var max = doc.scrollHeight - window.innerHeight;
    var ratio = max > 0 ? Math.min(1, Math.max(0, window.scrollY / max)) : 0;
    progressBar.style.transform = "scaleX(" + ratio + ")";
    topButton.classList.toggle("is-visible", window.scrollY > 480);
    scrollTicking = false;
  };

  var requestScrollUpdate = function () {
    if (!scrollTicking) {
      scrollTicking = true;
      window.requestAnimationFrame(updateScrollUi);
    }
  };

  window.addEventListener("scroll", requestScrollUpdate, { passive: true });
  window.addEventListener("resize", requestScrollUpdate);
  updateScrollUi();

  /* ---------------------------------------------
     Project filters
     --------------------------------------------- */
  var filterButtons = Array.prototype.slice.call(
    document.querySelectorAll(".filter-btn")
  );
  var projectCards = Array.prototype.slice.call(
    document.querySelectorAll("[data-project]")
  );
  var filterStatus = document.getElementById("filter-status");

  if (filterButtons.length && projectCards.length) {
    var filterLabels = {
      all: ["project", "projects"],
      web: ["web project", "web projects"],
      python: ["Python project", "Python projects"],
      ai: ["AI & vision project", "AI & vision projects"]
    };

    var applyFilter = function (filter) {
      var visibleCount = 0;

      projectCards.forEach(function (card) {
        var categories = (card.getAttribute("data-category") || "").split(/\s+/);
        var matches = filter === "all" || categories.indexOf(filter) !== -1;

        card.classList.toggle("is-hidden", !matches);
        if (matches) {
          visibleCount += 1;
          card.classList.add("is-visible");
        }
      });

      if (filterStatus) {
        var labels = filterLabels[filter] || ["project", "projects"];
        if (filter === "all") {
          filterStatus.textContent =
            "Showing all " + visibleCount + " " + (visibleCount === 1 ? labels[0] : labels[1]) + ".";
        } else {
          filterStatus.textContent =
            "Showing " +
            visibleCount +
            " " +
            (visibleCount === 1 ? labels[0] : labels[1]) +
            ".";
        }
      }
    };

    filterButtons.forEach(function (button) {
      button.addEventListener("click", function () {
        var filter = button.getAttribute("data-filter") || "all";

        filterButtons.forEach(function (btn) {
          var active = btn === button;
          btn.classList.toggle("is-active", active);
          btn.setAttribute("aria-pressed", String(active));
        });

        applyFilter(filter);
      });
    });

    applyFilter("all");
  }

  /* ---------------------------------------------
     Copy-to-clipboard buttons
     --------------------------------------------- */
  var copyToClipboard = function (text) {
    if (navigator.clipboard && window.isSecureContext) {
      return navigator.clipboard.writeText(text);
    }

    return new Promise(function (resolve, reject) {
      var textarea = document.createElement("textarea");
      textarea.value = text;
      textarea.setAttribute("readonly", "");
      textarea.style.position = "fixed";
      textarea.style.top = "-1000px";
      textarea.style.opacity = "0";
      document.body.appendChild(textarea);
      textarea.select();

      try {
        var succeeded = document.execCommand("copy");
        document.body.removeChild(textarea);
        if (succeeded) {
          resolve();
        } else {
          reject(new Error("Copy command was unsuccessful."));
        }
      } catch (error) {
        document.body.removeChild(textarea);
        reject(error);
      }
    });
  };

  Array.prototype.slice
    .call(document.querySelectorAll("[data-copy]"))
    .forEach(function (button) {
      var originalLabel = button.textContent;
      var resetTimer = null;

      button.addEventListener("click", function () {
        var value = button.getAttribute("data-copy") || "";

        copyToClipboard(value)
          .then(function () {
            button.textContent = "Copied!";
            button.classList.add("is-copied");
            button.setAttribute("aria-label", "Email address copied");
          })
          .catch(function () {
            button.textContent = "Copy failed";
          })
          .then(function () {
            if (resetTimer) {
              window.clearTimeout(resetTimer);
            }
            resetTimer = window.setTimeout(function () {
              button.textContent = originalLabel;
              button.classList.remove("is-copied");
              button.setAttribute("aria-label", "Copy email address");
            }, 2000);
          });
      });
    });

  /* ---------------------------------------------
     Contact form
     --------------------------------------------- */
  var form = document.getElementById("contact-form");

  if (form) {
    var submitButton = document.getElementById("contact-submit");
    var statusEl = document.getElementById("form-status");
    var honeypotEl = document.getElementById("website");

    var fieldMap = {
      name: {
        el: document.getElementById("name"),
        error: document.getElementById("name-error"),
        validate: function (value) {
          var clean = value.trim();
          if (!clean) return "Please enter your name.";
          if (clean.length < 2) return "Name must be at least 2 characters.";
          if (clean.length > 80) return "Name must be 80 characters or fewer.";
          return "";
        }
      },
      email: {
        el: document.getElementById("email"),
        error: document.getElementById("email-error"),
        validate: function (value) {
          var clean = value.trim();
          if (!clean) return "Please enter your email address.";
          if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(clean)) {
            return "Please enter a valid email address.";
          }
          if (clean.length > 254) {
            return "Email address must be 254 characters or fewer.";
          }
          return "";
        }
      },
      subject: {
        el: document.getElementById("subject"),
        error: document.getElementById("subject-error"),
        validate: function (value) {
          if (!value) return "Please choose a topic.";
          return "";
        }
      },
      message: {
        el: document.getElementById("message"),
        error: document.getElementById("message-error"),
        validate: function (value) {
          var clean = value.trim();
          if (!clean) return "Please write a message.";
          if (clean.length < 10) {
            return "Message must be at least 10 characters.";
          }
          if (clean.length > 2000) {
            return "Message must be 2000 characters or fewer.";
          }
          return "";
        }
      }
    };

    var setFieldError = function (field, message) {
      field.error.textContent = message || "";
      if (message) {
        field.el.setAttribute("aria-invalid", "true");
      } else {
        field.el.removeAttribute("aria-invalid");
      }
    };

    var validateField = function (key) {
      var field = fieldMap[key];
      var message = field.validate(field.el.value);
      setFieldError(field, message);
      return !message;
    };

    var clearFormStatus = function () {
      statusEl.className = "form-status";
      statusEl.textContent = "";
    };

    var showFormStatus = function (kind, message, includeEmailLink) {
      statusEl.className =
        "form-status is-visible " +
        (kind === "success" ? "is-success" : "is-error");
      statusEl.textContent = message;

      if (includeEmailLink) {
        statusEl.appendChild(document.createTextNode(" You can also email me at "));
        var emailLink = document.createElement("a");
        emailLink.href = "mailto:divyanshuchede71@gmail.com";
        emailLink.textContent = "divyanshuchede71@gmail.com";
        statusEl.appendChild(emailLink);
        statusEl.appendChild(document.createTextNode("."));
      }
    };

    Object.keys(fieldMap).forEach(function (key) {
      var field = fieldMap[key];

      field.el.addEventListener("blur", function () {
        validateField(key);
      });

      if (key === "subject") {
        field.el.addEventListener("change", function () {
          if (field.el.getAttribute("aria-invalid") === "true") {
            validateField(key);
          }
        });
      } else {
        field.el.addEventListener("input", function () {
          if (field.el.getAttribute("aria-invalid") === "true") {
            validateField(key);
          }
        });
      }
    });

    form.addEventListener("submit", function (event) {
      event.preventDefault();
      clearFormStatus();

      var firstInvalid = null;
      var allValid = true;

      Object.keys(fieldMap).forEach(function (key) {
        var valid = validateField(key);
        if (!valid) {
          allValid = false;
          if (!firstInvalid) {
            firstInvalid = fieldMap[key].el;
          }
        }
      });

      if (!allValid) {
        showFormStatus(
          "error",
          "Please fix the highlighted fields and try again.",
          false
        );
        if (firstInvalid) firstInvalid.focus();
        return;
      }

      var payload = {
        name: fieldMap.name.el.value.trim(),
        email: fieldMap.email.el.value.trim(),
        subject: fieldMap.subject.el.value,
        message: fieldMap.message.el.value.trim(),
        website: honeypotEl ? honeypotEl.value : ""
      };

      var config = window.PORTFOLIO_CONFIG || {};
      var apiBase = String(config.apiBaseUrl || "").replace(/\/+$/, "");
      var originalLabel = submitButton.textContent;

      submitButton.disabled = true;
      submitButton.textContent = "Sending...";

      fetch(apiBase + "/api/contact", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json"
        },
        body: JSON.stringify(payload)
      })
        .then(function (response) {
          return response
            .json()
            .catch(function () {
              return {};
            })
            .then(function (data) {
              return { ok: response.ok, status: response.status, data: data };
            });
        })
        .then(function (result) {
          if (result.ok && result.data && result.data.ok) {
            showFormStatus(
              "success",
              "Thanks, " +
                payload.name +
                " — your message has been sent. I'll reply to " +
                payload.email +
                " soon.",
              false
            );
            form.reset();
            Object.keys(fieldMap).forEach(function (key) {
              setFieldError(fieldMap[key], "");
            });
            return;
          }

          var serverErrors = result.data && result.data.errors;
          if (serverErrors) {
            Object.keys(serverErrors).forEach(function (key) {
              if (fieldMap[key]) {
                setFieldError(fieldMap[key], serverErrors[key]);
                if (!firstInvalid) firstInvalid = fieldMap[key].el;
              }
            });
            if (firstInvalid) firstInvalid.focus();
          }

          showFormStatus(
            "error",
            (result.data && result.data.message) ||
              "Something went wrong while sending your message.",
            result.status !== 422
          );
        })
        .catch(function () {
          showFormStatus(
            "error",
            "I couldn't reach the message service right now.",
            true
          );
        })
        .then(function () {
          submitButton.disabled = false;
          submitButton.textContent = originalLabel;
        });
    });
  }
})();
