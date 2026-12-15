import { Plugin } from '@opencode/plugin';
import { attachImages } from './image.mjs';

export default Plugin.define({
  id: 'mac-opencode-ssh-images',
  async setup(ctx) {
    const registration = await ctx.session.hook('prompt', async ({ prompt }) => {
      await attachImages(prompt);
    });
    return () => registration.dispose();
  },
});
