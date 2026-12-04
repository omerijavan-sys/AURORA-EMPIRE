export type FormulaGroup = 'physics' | 'mathematics' | 'chemistry' | 'constants';

export interface Formula {
  id: string;
  group: FormulaGroup;
  section: string;
  name: string;
  /** LaTeX */
  tex: string;
  note?: string;
  keywords?: string;
}

const f = (group: FormulaGroup, section: string, name: string, tex: string, note?: string, keywords?: string): Formula => ({
  id: `${group}-${section}-${name}`.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
  group, section, name, tex, note, keywords,
});

export const GROUP_LABEL: Record<FormulaGroup, string> = { physics: 'Physics', mathematics: 'Maths', chemistry: 'Chemistry', constants: 'Constants' };

export const FORMULAS: Formula[] = [
  // ---- constants (the 1-tap sheet)
  f('constants', 'Physics constants', 'Acceleration due to gravity', 'g = 9.81\\ \\text{m/s}^2', 'Many KCSE papers say to take g = 10 m/s². Use the value in the question.', 'gravity free fall'),
  f('constants', 'Physics constants', 'Speed of light in a vacuum', 'c = 3.0 \\times 10^{8}\\ \\text{m/s}', undefined, 'light em waves'),
  f('constants', 'Physics constants', 'Speed of sound in air', 'v \\approx 330\\ \\text{m/s}', 'Some papers use 340 m/s. Use the value given.', 'echo sound'),
  f('constants', 'Physics constants', 'Planck constant', 'h = 6.63 \\times 10^{-34}\\ \\text{J s}', undefined, 'photon quantum'),
  f('constants', 'Physics constants', 'Electron charge', 'e = 1.6 \\times 10^{-19}\\ \\text{C}', undefined, 'elementary charge coulomb'),
  f('constants', 'Physics constants', 'Electron mass', 'm_e = 9.11 \\times 10^{-31}\\ \\text{kg}'),
  f('constants', 'Physics constants', 'Electron volt', '1\\ \\text{eV} = 1.6 \\times 10^{-19}\\ \\text{J}'),
  f('constants', 'Physics constants', 'Gravitational constant', 'G = 6.67 \\times 10^{-11}\\ \\text{N m}^2\\text{kg}^{-2}'),
  f('constants', 'Physics constants', 'Permittivity of free space', '\\varepsilon_0 = 8.85 \\times 10^{-12}\\ \\text{F/m}'),
  f('constants', 'Physics constants', 'Permeability of free space', '\\mu_0 = 4\\pi \\times 10^{-7}\\ \\text{H/m}'),
  f('constants', 'Physics constants', 'Atmospheric pressure', 'P_{atm} = 1.01 \\times 10^{5}\\ \\text{Pa}', undefined, 'pressure 760 mmHg'),
  f('constants', 'Physics constants', 'Density of water', '\\rho = 1000\\ \\text{kg/m}^3 = 1\\ \\text{g/cm}^3'),
  f('constants', 'Physics constants', 'Specific heat capacity of water', 'c_w = 4200\\ \\text{J kg}^{-1}\\text{K}^{-1}', undefined, 'thermal heat'),
  f('constants', 'Physics constants', 'Specific latent heat of fusion of ice', 'l_f = 3.34 \\times 10^{5}\\ \\text{J/kg}', undefined, 'melting'),
  f('constants', 'Physics constants', 'Specific latent heat of vaporisation of water', 'l_v = 2.26 \\times 10^{6}\\ \\text{J/kg}', undefined, 'boiling steam'),
  f('constants', 'Physics constants', 'Absolute zero', '0\\ \\text{K} = -273\\ ^\\circ\\text{C}', 'T(K) = θ(°C) + 273', 'kelvin temperature'),
  f('constants', 'Chemistry constants', 'Avogadro constant', 'L = 6.02 \\times 10^{23}\\ \\text{mol}^{-1}', undefined, 'mole particles'),
  f('constants', 'Chemistry constants', 'Molar gas volume at r.t.p.', '24\\ \\text{dm}^3\\ \\text{mol}^{-1}', 'Room temperature and pressure (25 °C, 1 atm). At s.t.p. (0 °C) it is 22.4 dm³.', 'rtp stp gas volume'),
  f('constants', 'Chemistry constants', 'Molar gas volume at s.t.p.', '22.4\\ \\text{dm}^3\\ \\text{mol}^{-1}', 'Standard temperature and pressure (0 °C, 1 atm).', 'stp'),
  f('constants', 'Chemistry constants', 'Faraday constant', 'F = 96500\\ \\text{C mol}^{-1}', undefined, 'electrolysis'),
  f('constants', 'Chemistry constants', 'Universal gas constant', 'R = 8.31\\ \\text{J mol}^{-1}\\text{K}^{-1}'),
  f('constants', 'Relative atomic masses', 'Light elements', '\\text{H}=1,\\ \\text{C}=12,\\ \\text{N}=14,\\ \\text{O}=16,\\ \\text{Na}=23,\\ \\text{Mg}=24,\\ \\text{Al}=27', 'KCSE values. Use the table printed in your paper.', 'ram ar relative atomic mass'),
  f('constants', 'Relative atomic masses', 'Heavier elements', '\\text{S}=32,\\ \\text{Cl}=35.5,\\ \\text{K}=39,\\ \\text{Ca}=40,\\ \\text{Fe}=56,\\ \\text{Cu}=63.5,\\ \\text{Zn}=65', undefined, 'ram ar relative atomic mass'),

  // ---- physics
  f('physics', 'Linear motion', 'First equation of motion', 'v = u + at', undefined, 'suvat velocity acceleration'),
  f('physics', 'Linear motion', 'Second equation of motion', 's = ut + \\tfrac{1}{2}at^2', undefined, 'suvat displacement'),
  f('physics', 'Linear motion', 'Third equation of motion', 'v^2 = u^2 + 2as', undefined, 'suvat'),
  f('physics', 'Linear motion', 'Distance from average velocity', 's = \\dfrac{u + v}{2}\\,t'),
  f('physics', 'Linear motion', 'Acceleration', 'a = \\dfrac{v - u}{t}'),
  f('physics', 'Newton\'s laws', 'Newton\'s second law', 'F = ma', undefined, 'force mass acceleration'),
  f('physics', 'Newton\'s laws', 'Weight', 'W = mg'),
  f('physics', 'Newton\'s laws', 'Friction', 'F = \\mu R', 'μ = coefficient of friction, R = normal reaction.'),
  f('physics', 'Newton\'s laws', 'Momentum', 'p = mv'),
  f('physics', 'Newton\'s laws', 'Impulse', 'Ft = m(v - u)', 'Impulse = change in momentum.', 'force time collision'),
  f('physics', 'Newton\'s laws', 'Conservation of momentum', 'm_1u_1 + m_2u_2 = m_1v_1 + m_2v_2', undefined, 'collision'),
  f('physics', 'Work, energy & power', 'Work done', 'W = Fd\\cos\\theta'),
  f('physics', 'Work, energy & power', 'Kinetic energy', 'E_k = \\tfrac{1}{2}mv^2'),
  f('physics', 'Work, energy & power', 'Gravitational potential energy', 'E_p = mgh'),
  f('physics', 'Work, energy & power', 'Power', 'P = \\dfrac{W}{t} = Fv'),
  f('physics', 'Work, energy & power', 'Efficiency', '\\eta = \\dfrac{\\text{useful output}}{\\text{total input}} \\times 100\\%'),
  f('physics', 'Work, energy & power', 'Mechanical advantage', '\\text{MA} = \\dfrac{\\text{load}}{\\text{effort}},\\quad \\text{VR} = \\dfrac{d_e}{d_l}', undefined, 'machines velocity ratio'),
  f('physics', 'Pressure & matter', 'Density', '\\rho = \\dfrac{m}{V}'),
  f('physics', 'Pressure & matter', 'Pressure', 'P = \\dfrac{F}{A}'),
  f('physics', 'Pressure & matter', 'Pressure in a liquid', 'P = \\rho g h'),
  f('physics', 'Pressure & matter', 'Hooke\'s law', 'F = ke', 'e = extension, k = spring constant.', 'spring'),
  f('physics', 'Pressure & matter', 'Moments', '\\text{Moment} = F \\times d', 'Principle of moments: clockwise = anticlockwise.'),
  f('physics', 'Circular motion', 'Centripetal force', 'F = \\dfrac{mv^2}{r} = m\\omega^2 r'),
  f('physics', 'Circular motion', 'Angular and linear speed', 'v = \\omega r,\\quad \\omega = \\dfrac{2\\pi}{T}'),
  f('physics', 'Thermal physics', 'Heat energy', 'Q = mc\\Delta\\theta', undefined, 'specific heat capacity'),
  f('physics', 'Thermal physics', 'Latent heat', 'Q = ml'),
  f('physics', 'Thermal physics', 'Boyle\'s law', 'P_1V_1 = P_2V_2', 'Constant temperature.', 'gas'),
  f('physics', 'Thermal physics', 'Charles\'s law', '\\dfrac{V_1}{T_1} = \\dfrac{V_2}{T_2}', 'Constant pressure, T in kelvin.', 'gas'),
  f('physics', 'Thermal physics', 'General gas law', '\\dfrac{P_1V_1}{T_1} = \\dfrac{P_2V_2}{T_2}', undefined, 'gas'),
  f('physics', 'Waves & light', 'Wave equation', 'v = f\\lambda'),
  f('physics', 'Waves & light', 'Frequency and period', 'f = \\dfrac{1}{T}'),
  f('physics', 'Waves & light', 'Snell\'s law', 'n = \\dfrac{\\sin i}{\\sin r}', undefined, 'refraction refractive index'),
  f('physics', 'Waves & light', 'Lens / mirror equation', '\\dfrac{1}{f} = \\dfrac{1}{u} + \\dfrac{1}{v}', undefined, 'focal length optics'),
  f('physics', 'Waves & light', 'Magnification', 'm = \\dfrac{v}{u} = \\dfrac{h_i}{h_o}'),
  f('physics', 'Current electricity', 'Ohm\'s law', 'V = IR'),
  f('physics', 'Current electricity', 'Charge and current', 'Q = It'),
  f('physics', 'Current electricity', 'Electrical power', 'P = IV = I^2R = \\dfrac{V^2}{R}'),
  f('physics', 'Current electricity', 'Electrical energy', 'E = VIt = Pt', 'Cost = kWh × rate.', 'kwh bill'),
  f('physics', 'Current electricity', 'Resistance of a wire', 'R = \\dfrac{\\rho L}{A}'),
  f('physics', 'Current electricity', 'Resistors in series', 'R_T = R_1 + R_2 + R_3'),
  f('physics', 'Current electricity', 'Resistors in parallel', '\\dfrac{1}{R_T} = \\dfrac{1}{R_1} + \\dfrac{1}{R_2}', 'For two resistors: R_T = R₁R₂ / (R₁ + R₂).'),
  f('physics', 'Current electricity', 'E.m.f. and internal resistance', '\\varepsilon = I(R + r) = V + Ir', undefined, 'emf cell'),
  f('physics', 'Current electricity', 'Capacitance', 'C = \\dfrac{Q}{V},\\quad E = \\tfrac{1}{2}CV^2', undefined, 'capacitor'),
  f('physics', 'Electromagnetism', 'Force on a current-carrying wire', 'F = BIL\\sin\\theta', undefined, 'magnetic field motor'),
  f('physics', 'Electromagnetism', 'Magnetic flux', '\\Phi = BA'),
  f('physics', 'Electromagnetism', 'Faraday\'s law of induction', '\\varepsilon = -N\\dfrac{\\Delta\\Phi}{\\Delta t}', undefined, 'induced emf lenz'),
  f('physics', 'Electromagnetism', 'Ideal transformer', '\\dfrac{V_s}{V_p} = \\dfrac{N_s}{N_p} = \\dfrac{I_p}{I_s}', 'Efficiency 100%: V_pI_p = V_sI_s.', 'transformer coil turns'),
  f('physics', 'Modern physics', 'Photon energy', 'E = hf = \\dfrac{hc}{\\lambda}', undefined, 'quantum'),
  f('physics', 'Modern physics', 'Photoelectric effect', 'hf = \\phi + \\tfrac{1}{2}mv_{max}^2', 'φ = work function.', 'threshold frequency'),
  f('physics', 'Modern physics', 'Radioactive decay', 'N = N_0\\left(\\tfrac{1}{2}\\right)^{t/T_{1/2}}', undefined, 'half life'),
  f('physics', 'Modern physics', 'Mass-energy', 'E = mc^2'),

  // ---- mathematics
  f('mathematics', 'Calculus', 'Power rule (differentiation)', '\\dfrac{d}{dx}(ax^n) = nax^{n-1}'),
  f('mathematics', 'Calculus', 'Chain rule', '\\dfrac{dy}{dx} = \\dfrac{dy}{du}\\times\\dfrac{du}{dx}'),
  f('mathematics', 'Calculus', 'Product rule', '\\dfrac{d}{dx}(uv) = u\\dfrac{dv}{dx} + v\\dfrac{du}{dx}'),
  f('mathematics', 'Calculus', 'Quotient rule', '\\dfrac{d}{dx}\\left(\\dfrac{u}{v}\\right) = \\dfrac{v\\,u\' - u\\,v\'}{v^2}'),
  f('mathematics', 'Calculus', 'Stationary points', '\\dfrac{dy}{dx} = 0,\\quad \\dfrac{d^2y}{dx^2} \\begin{cases} < 0 & \\text{max} \\\\ > 0 & \\text{min} \\end{cases}', undefined, 'turning points maximum minimum'),
  f('mathematics', 'Calculus', 'Tangent to a curve', 'y - y_1 = m(x - x_1),\\quad m = \\dfrac{dy}{dx}'),
  f('mathematics', 'Calculus', 'Velocity and acceleration', 'v = \\dfrac{ds}{dt},\\quad a = \\dfrac{dv}{dt}'),
  f('mathematics', 'Calculus', 'Power rule (integration)', '\\int ax^n\\,dx = \\dfrac{ax^{n+1}}{n+1} + c,\\ n \\neq -1'),
  f('mathematics', 'Calculus', 'Definite integral', '\\int_a^b f(x)\\,dx = F(b) - F(a)'),
  f('mathematics', 'Calculus', 'Area under a curve', 'A = \\int_a^b y\\,dx', undefined, 'integration'),
  f('mathematics', 'Calculus', 'Volume of revolution (x-axis)', 'V = \\pi\\int_a^b y^2\\,dx'),
  f('mathematics', 'Algebra', 'Quadratic formula', 'x = \\dfrac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}'),
  f('mathematics', 'Algebra', 'Laws of logarithms', '\\log(ab) = \\log a + \\log b,\\ \\log\\tfrac{a}{b} = \\log a - \\log b,\\ \\log a^n = n\\log a'),
  f('mathematics', 'Algebra', 'Arithmetic progression', 'T_n = a + (n-1)d,\\quad S_n = \\dfrac{n}{2}\\left[2a + (n-1)d\\right]', undefined, 'ap'),
  f('mathematics', 'Algebra', 'Geometric progression', 'T_n = ar^{n-1},\\quad S_n = \\dfrac{a(r^n - 1)}{r - 1}', undefined, 'gp'),
  f('mathematics', 'Algebra', 'Binomial expansion', '(a+b)^n = \\sum_{k=0}^{n}\\binom{n}{k}a^{n-k}b^k'),
  f('mathematics', 'Trigonometry', 'Basic identities', '\\sin^2\\theta + \\cos^2\\theta = 1,\\quad \\tan\\theta = \\dfrac{\\sin\\theta}{\\cos\\theta}'),
  f('mathematics', 'Trigonometry', 'Sine rule', '\\dfrac{a}{\\sin A} = \\dfrac{b}{\\sin B} = \\dfrac{c}{\\sin C}'),
  f('mathematics', 'Trigonometry', 'Cosine rule', 'a^2 = b^2 + c^2 - 2bc\\cos A'),
  f('mathematics', 'Trigonometry', 'Area of a triangle', 'A = \\tfrac{1}{2}ab\\sin C'),
  f('mathematics', 'Coordinate geometry', 'Gradient and distance', 'm = \\dfrac{y_2 - y_1}{x_2 - x_1},\\quad d = \\sqrt{(x_2-x_1)^2 + (y_2-y_1)^2}'),
  f('mathematics', 'Coordinate geometry', 'Equation of a circle', '(x - a)^2 + (y - b)^2 = r^2'),
  f('mathematics', 'Mensuration', 'Circle', 'A = \\pi r^2,\\quad C = 2\\pi r'),
  f('mathematics', 'Mensuration', 'Cylinder and cone', 'V_{cyl} = \\pi r^2 h,\\quad V_{cone} = \\tfrac{1}{3}\\pi r^2 h'),
  f('mathematics', 'Mensuration', 'Sphere', 'V = \\tfrac{4}{3}\\pi r^3,\\quad A = 4\\pi r^2'),

  // ---- chemistry
  f('chemistry', 'Mole concept', 'Moles from mass', 'n = \\dfrac{m}{M_r}', 'M_r in g/mol.', 'mole molar mass'),
  f('chemistry', 'Mole concept', 'Moles of gas (r.t.p.)', 'n = \\dfrac{V}{24\\ \\text{dm}^3}', 'Use 22.4 dm³ at s.t.p.', 'gas volume'),
  f('chemistry', 'Mole concept', 'Number of particles', 'N = n \\times L'),
  f('chemistry', 'Mole concept', 'Relative formula mass', 'M_r = \\sum (\\text{atoms} \\times A_r)'),
  f('chemistry', 'Mole concept', 'Empirical formula', '\\text{ratio} = \\dfrac{\\%\\ \\text{or mass}}{A_r}\\ \\to\\ \\text{simplest whole numbers}'),
  f('chemistry', 'Solutions', 'Molarity', 'C = \\dfrac{n}{V(\\text{dm}^3)}', 'cm³ ÷ 1000 = dm³.', 'concentration mol per dm3'),
  f('chemistry', 'Solutions', 'Moles from solution', 'n = C \\times \\dfrac{V(\\text{cm}^3)}{1000}'),
  f('chemistry', 'Solutions', 'Concentration in g/dm³', '\\text{g/dm}^3 = \\text{mol/dm}^3 \\times M_r'),
  f('chemistry', 'Solutions', 'Dilution', 'C_1V_1 = C_2V_2'),
  f('chemistry', 'Solutions', 'Titration', '\\dfrac{C_aV_a}{n_a} = \\dfrac{C_bV_b}{n_b}', 'n = coefficients in the balanced equation.', 'acid base neutralisation'),
  f('chemistry', 'Yield & purity', 'Percentage yield', '\\%\\ \\text{yield} = \\dfrac{\\text{actual}}{\\text{theoretical}} \\times 100'),
  f('chemistry', 'Yield & purity', 'Percentage purity', '\\%\\ \\text{purity} = \\dfrac{\\text{mass of pure substance}}{\\text{mass of sample}} \\times 100'),
  f('chemistry', 'Yield & purity', 'Percentage composition', '\\%\\ \\text{of element} = \\dfrac{n \\times A_r}{M_r} \\times 100'),
  f('chemistry', 'Gases', 'Gay-Lussac / Avogadro', '\\dfrac{V_1}{V_2} = \\dfrac{n_1}{n_2}', 'At the same T and P, gas volumes are in the mole ratio.'),
  f('chemistry', 'Gases', 'Ideal gas equation', 'PV = nRT', undefined, 'r gas constant'),
  f('chemistry', 'Gases', 'Graham\'s law', '\\dfrac{R_1}{R_2} = \\sqrt{\\dfrac{M_2}{M_1}}', undefined, 'diffusion rate'),
  f('chemistry', 'Energy & electrolysis', 'Heat change', 'Q = mc\\Delta T,\\quad \\Delta H = -\\dfrac{Q}{n}', undefined, 'enthalpy calorimetry'),
  f('chemistry', 'Energy & electrolysis', 'Quantity of electricity', 'Q = It', undefined, 'faraday electrolysis'),
  f('chemistry', 'Energy & electrolysis', 'Faraday\'s first law', '\\text{moles of substance} = \\dfrac{It}{zF}', 'z = electrons transferred per ion.'),
  f('chemistry', 'Acids & rates', 'pH', '\\text{pH} = -\\log_{10}[\\text{H}^+]'),
  f('chemistry', 'Acids & rates', 'Rate of reaction', '\\text{rate} = \\dfrac{\\text{change in quantity}}{\\text{time}}'),
];

export function searchFormulas(list: Formula[], query: string): Formula[] {
  const terms = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!terms.length) return list;
  return list.filter((x) => {
    const hay = `${x.name} ${x.section} ${x.keywords ?? ''} ${x.note ?? ''} ${x.tex.replace(/\\[a-z]+/gi, ' ')}`.toLowerCase();
    return terms.every((t) => hay.includes(t));
  });
}
