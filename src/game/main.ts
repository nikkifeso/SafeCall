import { AUTO, Game, Scale } from 'phaser';
import { Factory, VIEW_WIDTH, VIEW_HEIGHT } from './scenes/Factory';

const config: Phaser.Types.Core.GameConfig = {
    type: AUTO,
    width: VIEW_WIDTH,   // map width minus the cropped wall edges
    height: VIEW_HEIGHT,
    parent: 'game-container',
    transparent: true,   // the page's themed background shows around the map
    antialias: true,   // smooth illustrated art, not pixel art
    physics: { default: 'arcade', arcade: { debug: false } },
    scale: { mode: Scale.FIT, autoCenter: Scale.CENTER_BOTH },
    scene: [Factory],
};

const StartGame = (parent: string) => new Game({ ...config, parent });

export default StartGame;
