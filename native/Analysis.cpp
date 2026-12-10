#include "Analysis.h"
#include <algorithm>
#include <cmath>
#include <numeric>
#include <stdexcept>

namespace dam {
static constexpr double PI = 3.14159265358979323846;
std::vector<double> leastSquares(std::vector<std::vector<double>> a, std::vector<double> b) {
    const int m = static_cast<int>(a.size());
    const int n = m ? static_cast<int>(a[0].size()) : 0;
    if (!n || m < n || b.size() != a.size())
        throw std::runtime_error("Least-squares dimensions are invalid.");
    // Column scaling and Householder QR avoid forming A'A (and squaring its condition number).
    std::vector<double> scales(n, 0.0);
    for (int j = 0; j < n; ++j) {
        for (int i = 0; i < m; ++i)
            scales[j] = std::hypot(scales[j], a[i][j]);
        if (scales[j] < 1e-14)
            throw std::runtime_error("Rank-deficient design matrix.");
        for (int i = 0; i < m; ++i)
            a[i][j] /= scales[j];
    }
    for (int k = 0; k < n; ++k) {
        double norm = 0;
        for (int i = k; i < m; ++i)
            norm = std::hypot(norm, a[i][k]);
        if (norm < 1e-11)
            throw std::runtime_error("Rank-deficient design matrix.");
        const double alpha = -std::copysign(norm, a[k][k]);
        std::vector<double> v(m - k);
        for (int i = k; i < m; ++i)
            v[i - k] = a[i][k];
        v[0] -= alpha;
        double vv = std::inner_product(v.begin(), v.end(), v.begin(), 0.0);
        if (vv < 1e-25)
            throw std::runtime_error("Degenerate QR factorization.");
        for (int j = k; j < n; ++j) {
            double dot = 0;
            for (int i = k; i < m; ++i)
                dot += v[i - k] * a[i][j];
            for (int i = k; i < m; ++i)
                a[i][j] -= 2 * v[i - k] * dot / vv;
        }
        double dot = 0;
        for (int i = k; i < m; ++i)
            dot += v[i - k] * b[i];
        for (int i = k; i < m; ++i)
            b[i] -= 2 * v[i - k] * dot / vv;
    }
    std::vector<double> x(n);
    for (int j = n - 1; j >= 0; --j) {
        double s = b[j];
        for (int k = j + 1; k < n; ++k)
            s -= a[j][k] * x[k];
        x[j] = s / a[j][j];
    }
    for (int j = 0; j < n; ++j)
        x[j] /= scales[j];
    return x;
}
Metrics metrics(const std::vector<double> &observed, const std::vector<double> &predicted) {
    Metrics r;
    double sq = 0, ab = 0, b = 0, mx = 0;
    const size_t n = std::min(observed.size(), predicted.size());
    for (size_t i = 0; i < n; ++i)
        if (std::isfinite(observed[i]) && std::isfinite(predicted[i])) {
            double e = predicted[i] - observed[i];
            sq += e * e;
            ab += std::abs(e);
            b += e;
            mx = std::max(mx, std::abs(e));
            ++r.count;
        }
    if (r.count) {
        r.rmse = std::sqrt(sq / r.count);
        r.mae = ab / r.count;
        r.bias = b / r.count;
        r.maximum = mx;
    }
    return r;
}
std::vector<double> acf(const std::vector<double> &input, int lags) {
    std::vector<double> x;
    for (double v : input)
        if (std::isfinite(v))
            x.push_back(v);
    if (x.empty())
        return {};
    lags = std::min(lags, static_cast<int>(x.size()) - 1);
    const double mean = std::accumulate(x.begin(), x.end(), 0.0) / x.size();
    for (double &v : x)
        v -= mean;
    double den = std::inner_product(x.begin(), x.end(), x.begin(), 0.0);
    std::vector<double> r(lags + 1, 0);
    r[0] = 1;
    if (den < 1e-24)
        return r;
    for (int k = 1; k <= lags; ++k) {
        double s = 0;
        for (size_t i = k; i < x.size(); ++i)
            s += x[i] * x[i - k];
        r[k] = s / den;
    }
    return r;
}
std::vector<double> pacf(const std::vector<double> &r) {
    if (r.empty())
        return {};
    std::vector<double> out(r.size(), 0), phi(r.size(), 0);
    out[0] = 1;
    double v = 1;
    for (size_t k = 1; k < r.size(); ++k) {
        double sum = 0;
        for (size_t j = 1; j < k; ++j)
            sum += phi[j] * r[k - j];
        if (v < 1e-12)
            break;
        double ref = std::clamp((r[k] - sum) / v, -0.999999, 0.999999);
        auto old = phi;
        for (size_t j = 1; j < k; ++j)
            phi[j] = old[j] - ref * old[k - j];
        phi[k] = ref;
        out[k] = ref;
        v *= 1 - ref * ref;
    }
    return out;
}
double deterministicAt(const std::vector<double> &b, double t, double p, bool seasonal) {
    double v = b[0] + b[1] * t / p;
    if (seasonal)
        v += b[2] * std::sin(2 * PI * t / p) + b[3] * std::cos(2 * PI * t / p);
    return v;
}
static std::vector<double> fitAR(const std::vector<double> &x, int end, int order, int holdback) {
    if (order == 0)
        return {};
    std::vector<std::vector<double>> a;
    std::vector<double> b;
    for (int t = holdback; t < end; ++t) {
        std::vector<double> row(order);
        for (int j = 0; j < order; ++j)
            row[j] = x[t - 1 - j];
        a.push_back(row);
        b.push_back(x[t]);
    }
    return leastSquares(std::move(a), std::move(b));
}
std::vector<double> forecastResidual(const std::vector<double> &history, const std::vector<double> &phi,
                                     int steps) {
    auto v = history;
    std::vector<double> out;
    for (int h = 0; h < steps; ++h) {
        double f = 0;
        for (size_t j = 0; j < phi.size(); ++j)
            f += phi[j] * v[v.size() - 1 - j];
        v.push_back(f);
        out.push_back(f);
    }
    return out;
}
// Regularized upper incomplete gamma, used only for a chi-square tail probability.
static double gammaQ(double a, double x) {
    if (x <= 0)
        return 1;
    const double factor = std::exp(-x + a * std::log(x) - std::lgamma(a));
    if (x < a + 1) {
        double sum = 1 / a, term = sum, ap = a;
        for (int n = 1; n < 300; ++n) {
            ++ap;
            term *= x / ap;
            sum += term;
            if (std::abs(term) < std::abs(sum) * 1e-14)
                break;
        }
        return std::clamp(1 - sum * factor, 0.0, 1.0);
    }
    double b = x + 1 - a, c = 1e300, d = 1 / b, h = d;
    for (int i = 1; i < 300; ++i) {
        double an = -i * (i - a);
        b += 2;
        d = an * d + b;
        if (std::abs(d) < 1e-300)
            d = 1e-300;
        c = b + an / c;
        if (std::abs(c) < 1e-300)
            c = 1e-300;
        d = 1 / d;
        double del = d * c;
        h *= del;
        if (std::abs(del - 1) < 1e-14)
            break;
    }
    return std::clamp(factor * h, 0.0, 1.0);
}
Result analyze(const std::vector<double> &y, Config cfg) {
    const int n = static_cast<int>(y.size());
    if (cfg.train < 40 || cfg.train >= n)
        throw std::runtime_error("Training count must be at least 40 and smaller than the series length.");
    if (cfg.horizon < 1 || cfg.horizon > 30 || n - cfg.train < cfg.horizon + 5)
        throw std::runtime_error("At least horizon + 5 held-out observations are required (horizon 1..30).");
    if (!std::isfinite(cfg.period) || cfg.period < 2)
        throw std::runtime_error("Period must be a finite number >= 2 observations.");
    if (cfg.maxOrder < 1 || cfg.maxOrder > 100)
        throw std::runtime_error("Maximum AR order must be 1..100.");
    for (double v : y)
        if (!std::isfinite(v))
            throw std::runtime_error("Input contains non-finite values. Inspect data before modeling.");
    cfg.maxOrder = std::min(cfg.maxOrder, (cfg.train - 12) / 4);
    Result r;
    r.config = cfg;
    r.commonHoldback = cfg.maxOrder;
    const int dim = cfg.seasonal ? 4 : 2;
    std::vector<std::vector<double>> a(cfg.train, std::vector<double>(dim));
    for (int t = 0; t < cfg.train; ++t) {
        a[t][0] = 1;
        a[t][1] = (t + 1) / cfg.period;
        if (cfg.seasonal) {
            a[t][2] = std::sin(2 * PI * (t + 1) / cfg.period);
            a[t][3] = std::cos(2 * PI * (t + 1) / cfg.period);
        }
    }
    r.beta = leastSquares(a, std::vector<double>(y.begin(), y.begin() + cfg.train));
    r.deterministic.resize(n);
    r.trend.resize(n);
    r.seasonal.resize(n);
    r.remainder.resize(n);
    for (int t = 0; t < n; ++t) {
        r.trend[t] = r.beta[0] + r.beta[1] * (t + 1) / cfg.period;
        r.deterministic[t] = deterministicAt(r.beta, t + 1, cfg.period, cfg.seasonal);
        r.seasonal[t] = r.deterministic[t] - r.trend[t];
        r.remainder[t] = y[t] - r.deterministic[t];
    }
    std::vector<double> trainR(r.remainder.begin(), r.remainder.begin() + cfg.train);
    r.acf = acf(trainR, std::min(40, cfg.train / 4));
    r.pacf = pacf(r.acf);
    double energy = std::inner_product(trainR.begin(), trainR.end(), trainR.begin(), 0.0);
    double best = std::numeric_limits<double>::infinity();
    if (energy / cfg.train > 1e-18)
        for (int p = 1; p <= cfg.maxOrder; ++p) {
            try {
                auto phi = fitAR(r.remainder, cfg.train, p, cfg.maxOrder);
                double sse = 0;
                for (int t = cfg.maxOrder; t < cfg.train; ++t) {
                    double f = 0;
                    for (int j = 0; j < p; ++j)
                        f += phi[j] * trainR[t - j - 1];
                    sse += std::pow(trainR[t] - f, 2);
                }
                int count = cfg.train - cfg.maxOrder;
                double likelihood = count * std::log(std::max(sse / count, 1e-24));
                Candidate c{p, likelihood + 2 * p, likelihood + p * std::log(static_cast<double>(count))};
                r.candidates.push_back(c);
                if (c.bic < best) {
                    best = c.bic;
                    r.order = p;
                }
            } catch (const std::runtime_error &) {
                r.notes.push_back("Skipped a rank-deficient AR candidate.");
            }
        }
    if (!r.order)
        r.notes.push_back(
            "Residual variance is negligible or AR is not estimable: deterministic model used (AR order 0).");
    r.phi = fitAR(r.remainder, cfg.train, r.order, r.order);
    r.fitted.assign(n, NaN);
    r.innovations.assign(n, NaN);
    double innovationSSE = 0;
    int innovationN = 0;
    for (int t = r.order; t < cfg.train; ++t) {
        double f = 0;
        for (int j = 0; j < r.order; ++j)
            f += r.phi[j] * r.remainder[t - 1 - j];
        r.fitted[t] = r.deterministic[t] + f;
        r.innovations[t] = y[t] - r.fitted[t];
        innovationSSE += r.innovations[t] * r.innovations[t];
        ++innovationN;
    }
    r.fitMetrics = metrics(y, r.fitted);
    std::vector<double> innov(r.innovations.begin() + r.order, r.innovations.begin() + cfg.train);
    int diagLag = std::min(static_cast<int>(innov.size()) / 5, std::max(20, r.order + 5));
    r.innovationAcf = acf(innov, std::min(40, static_cast<int>(innov.size()) / 4));
    if (diagLag > r.order && innovationSSE > 1e-18) {
        auto corr = acf(innov, diagLag);
        double q = 0;
        for (int k = 1; k <= diagLag; ++k)
            q += corr[k] * corr[k] / (innov.size() - k);
        q *= innov.size() * (innov.size() + 2.0);
        int df = diagLag - r.order;
        r.diagnostic = {q, gammaQ(df / 2.0, q / 2.0), diagLag, df};
    }
    r.rolling.assign(cfg.horizon, std::vector<double>(n, NaN));
    std::vector<std::vector<double>> naive(cfg.horizon, std::vector<double>(n, NaN)), trend = naive;
    // All horizons use exactly the same forecast origins; the origin itself is unobserved.
    for (int origin = cfg.train; origin + cfg.horizon <= n; ++origin) {
        std::vector<double> hist(r.remainder.begin(), r.remainder.begin() + origin);
        auto f = forecastResidual(hist, r.phi, cfg.horizon);
        for (int h = 1; h <= cfg.horizon; ++h) {
            int t = origin + h - 1;
            r.rolling[h - 1][t] = r.deterministic[t] + f[h - 1];
            naive[h - 1][t] = y[origin - 1];
            trend[h - 1][t] = r.deterministic[t];
        }
        ++r.commonOrigins;
    }
    for (int h = 1; h <= cfg.horizon; ++h)
        r.scores.push_back(
            {h, metrics(y, naive[h - 1]), metrics(y, trend[h - 1]), metrics(y, r.rolling[h - 1])});
    r.fixed.assign(n, NaN);
    r.fixedLower.assign(n, NaN);
    r.fixedUpper.assign(n, NaN);
    auto f = forecastResidual(trainR, r.phi, n - cfg.train);
    std::vector<double> psi(n - cfg.train, 0);
    psi[0] = 1;
    double varianceSum = 0;
    double sigma2 = innovationSSE / std::max(1, innovationN - r.order);
    for (int h = 0; h < n - cfg.train; ++h) {
        if (h > 0)
            for (int j = 1; j <= r.order && j <= h; ++j)
                psi[h] += r.phi[j - 1] * psi[h - j];
        varianceSum += psi[h] * psi[h];
        double width = 1.95996398454 * std::sqrt(sigma2 * varianceSum);
        int t = cfg.train + h;
        r.fixed[t] = r.deterministic[t] + f[h];
        r.fixedLower[t] = r.fixed[t] - width;
        r.fixedUpper[t] = r.fixed[t] + width;
        if (!std::isfinite(r.fixed[t]) || std::abs(r.fixed[t]) > 1e12)
            throw std::runtime_error("Recursive forecast diverged. Reduce AR order or inspect the series.");
    }
    r.fixedMetrics = metrics(y, r.fixed);
    if (cfg.seasonal && cfg.train < 2 * cfg.period)
        r.notes.push_back(
            "Training interval covers fewer than two seasonal cycles; seasonal estimates may be uncertain.");
    r.notes.push_back(
        "BIC candidates share a common holdback; selected AR is refitted on all eligible training rows.");
    r.notes.push_back("Forecast intervals condition on fitted deterministic terms and AR parameters; "
                      "parameter uncertainty is excluded.");
    r.notes.push_back("Rolling forecasts update observations, not coefficients; all methods share the same "
                      "origins at each horizon.");
    return r;
}
} // namespace dam
