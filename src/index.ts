import { Plugin } from '@opencode/plugin';
import { attachImages } from './image.mjs';

export default Plugin.define({
  id: 'opencode-ssh-image',
  async setup(ctx) {
    const registration = await ctx.session.hook('prompt', async ({ prompt }) => {
      await attachImages(prompt);
    });
    return () => registration.dispose();
  },
});
