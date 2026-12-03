### The response to a drive

Start from the equation at the top:

$$m\ddot x + b\dot x + kx = F\cos\Omega t.$$

Take the ansatz of $x = C\,e^{i\Omega t} + C^* e^{-i\Omega t}$, where $C$ is a complex term and $C^*$ is its complex conjugate. On the right-hand side, write the cosine with exponentials, $\cos\Omega t = \tfrac12\left(e^{i\Omega t}+e^{-i\Omega t}\right)$:

$$m\ddot x + b\dot x + kx = \frac F2\left(e^{i\Omega t}+e^{-i\Omega t}\right).$$

Substitute the ansatz. Each time derivative of $e^{\pm i\Omega t}$ brings down a factor $\pm i\Omega$:

$$m\left(-\Omega^2\right)\left(C e^{i\Omega t} + C^* e^{-i\Omega t}\right) + b\left(i\Omega\right)\left(C e^{i\Omega t} - C^* e^{-i\Omega t}\right) + k\left(C e^{i\Omega t} + C^* e^{-i\Omega t}\right) = \frac F2\left(e^{i\Omega t}+e^{-i\Omega t}\right).$$

Expand it and collect the terms by exponential:

$$\left(k - m\Omega^2 + ib\Omega\right) C\,e^{i\Omega t} + \left(k - m\Omega^2 - ib\Omega\right) C^* e^{-i\Omega t} = \frac F2\,e^{i\Omega t} + \frac F2\,e^{-i\Omega t}.$$

$e^{i\Omega t}$ and $e^{-i\Omega t}$ are independent functions of $t$, so the two sides must match exponential by exponential. The $e^{i\Omega t}$ terms solve for $C$ and the $e^{-i\Omega t}$ terms solve for $C^*$:

$$C = \frac{F/2}{k - m\Omega^2 + ib\Omega}, \qquad C^* = \frac{F/2}{k - m\Omega^2 - ib\Omega},$$

which are indeed complex conjugates of each other. Define the response function

$$\chi(\Omega) = \frac{1}{k - m\Omega^2 + ib\Omega},$$

so that $C = \tfrac F2\,\chi(\Omega)$: the response is the drive multiplied by $\chi$. The motion is

$$x(t) = \frac F2\left[\chi(\Omega)\,e^{i\Omega t} + \chi(\Omega)^* e^{-i\Omega t}\right] = F\,\mathrm{Re}\!\left[\chi(\Omega)\,e^{i\Omega t}\right].$$

Express the response $\chi(\Omega)$ as a complex number in polar form, with magnitude $|\chi|$ and angle $-\varphi$:

$$\chi(\Omega) = |\chi|\,e^{-i\varphi}.$$

Put this into the motion and take the real part:

$$x(t) = F\,\mathrm{Re}\!\left[|\chi|\,e^{-i\varphi}\,e^{i\Omega t}\right] = F|\chi|\,\mathrm{Re}\!\left[e^{i(\Omega t-\varphi)}\right] = F|\chi|\cos(\Omega t-\varphi).$$

So the mass oscillates at the drive frequency with amplitude $A = F|\chi|$, lagging the drive by $\varphi$. The magnitude and angle of $\chi = 1/(k-m\Omega^2+ib\Omega)$ give

$$A = \frac{F}{\sqrt{(k-m\Omega^2)^2 + b^2\Omega^2}}, \qquad \tan\varphi = \frac{b\Omega}{k-m\Omega^2}.$$

Because $b\Omega \ge 0$, the lag $\varphi$ runs from 0 to 180°. $A$ and $\varphi$ are plotted above.

### What $\omega_0$, $\gamma$ and $Q$ mean

Take the drive away, $F=0$, and try $x = e^{st}$. Then $\dot x = s\,e^{st}$ and $\ddot x = s^2 e^{st}$, so the equation becomes

$$\left(ms^2 + bs + k\right)e^{st} = 0.$$

$e^{st}$ is never zero, so the bracket must be:

$$ms^2 + bs + k = 0.$$

This is a quadratic in $s$. Its solutions are

$$s = \frac{-b \pm \sqrt{b^2 - 4mk}}{2m} = -\frac{b}{2m} \pm \sqrt{\frac{b^2}{4m^2} - \frac km}.$$

Name $\gamma = b/2m$ and $\omega_0 = \sqrt{k/m}$. For weak damping, $\gamma < \omega_0$, the square root is imaginary:

$$s = -\gamma \pm i\sqrt{\omega_0^2 - \gamma^2}, \qquad\text{so}\qquad x = e^{-\gamma t}\,e^{\pm i\sqrt{\omega_0^2-\gamma^2}\,t}.$$

Left alone, the mass rings at $\sqrt{\omega_0^2-\gamma^2} \approx \omega_0$ and its amplitude dies away as $e^{-\gamma t}$. So $\omega_0$ is the natural, or resonance, frequency, and $\gamma$ is the decay rate of the amplitude. The energy decays twice as fast, as $e^{-2\gamma t}$. The quality factor is, by definition, $Q = \omega_0/2\gamma$.

Why $\gamma$ is the half-width of the peak: divide the amplitude by $m$ and write it with $\omega_0$ and $\gamma$,

$$A = \frac{F/m}{\sqrt{(\omega_0^2-\Omega^2)^2 + 4\gamma^2\Omega^2}}.$$

Close to the peak, with $\Omega \approx \omega_0$ and $\gamma \ll \omega_0$, we have $\omega_0^2-\Omega^2 = (\omega_0-\Omega)(\omega_0+\Omega) \approx 2\omega_0(\omega_0-\Omega)$ and $4\gamma^2\Omega^2 \approx 4\gamma^2\omega_0^2$, so

$$A \approx \frac{F}{2m\omega_0}\,\frac{1}{\sqrt{(\Omega-\omega_0)^2+\gamma^2}}.$$

This is a Lorentzian.

To see the phase lag, watch the ball against the orange force arrow in the animation, and drag across a plot to change $\Omega$. Well below $\omega_0$ the ball is at its far right when the arrow points furthest right: in step, $\varphi \approx 0^\circ$. At $\omega_0$ the ball is crossing the centre at full speed when the arrow is longest: a quarter cycle behind, $\varphi = 90^\circ$. Well above $\omega_0$ the ball is at its far left when the arrow points right: moving against the drive, $\varphi \to 180^\circ$.
